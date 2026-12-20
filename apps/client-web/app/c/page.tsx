'use client';
import './claim.css';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  QrCode,
  ArrowRight,
  ArrowLeft,
  Camera,
  History,
  CheckCircle2,
  Trash2,
  Download,
  AlertCircle,
} from 'lucide-react';
import Navbar from '../../components/Navbar';
import { useLanguage } from '../../components/LanguageProvider';
import { getCurrentUser, User as AuthUser } from '../../lib/api';
import {
  getSavedClaimedSessions,
  removeSavedClaimedSession,
  SavedClaimedSession,
} from '../../lib/photobooth/claimedSessionsStore';

export default function ClaimIndexPage() {
  const router = useRouter();
  const { language } = useLanguage();
  const id = language === 'id';

  const [tokenInput, setTokenInput] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [recentSessions, setRecentSessions] = useState<SavedClaimedSession[]>([]);

  useEffect(() => {
    setRecentSessions(getSavedClaimedSessions());
    getCurrentUser()
      .then((u) => {
        if (u) setCurrentUser(u);
      })
      .catch(() => {});
  }, []);

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    let cleaned = tokenInput.trim();
    if (!cleaned) {
      setError(
        id
          ? 'Masukkan kode sesi atau tempel tautan QR photobooth Anda.'
          : 'Please enter your session code or paste your photobooth QR link.'
      );
      return;
    }

    if (cleaned.includes('/c/')) {
      const parts = cleaned.split('/c/');
      cleaned = parts[parts.length - 1].split(/[?#]/)[0].trim();
    }

    if (cleaned.length < 4) {
      setError(id ? 'Kode klaim terlalu pendek. Periksa kembali struk atau QR Anda.' : 'Claim code is too short.');
      return;
    }

    router.push(`/c/${encodeURIComponent(cleaned)}`);
  };

  const handleRemoveSession = (token: string) => {
    const updated = removeSavedClaimedSession(token);
    setRecentSessions(updated);
  };

  return (
    <div className="pp-claim min-h-screen bg-[#fff3d1] text-[#17352f] flex flex-col">
      <Navbar user={currentUser} onOpenAuth={() => router.push('/login?redirect=/c')} />

      {/* Deep Forest-Teal Sunburst Ticket Band (Exact Match with Powerplay_web /profil) */}
      <section className="pp-teal-band">
        <div className="max-w-3xl w-full mx-auto px-4 sm:px-6 relative z-10">
          <p className="inline-flex items-center gap-2 text-xs font-bold uppercase tracking-[0.16em] text-[#f6cb70] mb-3"
             style={{ fontFamily: 'var(--font-label, Barlow, sans-serif)' }}>
            <QrCode className="w-4 h-4" />
            <span>{id ? 'Kartu & Struk Photobooth · PowerPlay 3.0' : 'Photobooth Claim · PowerPlay 3.0'}</span>
          </p>
          <h1 className="font-display text-4xl sm:text-5xl text-[#fff6d1] leading-[1.02] tracking-tight">
            {id ? 'Ambil foto & video sesi kamu' : 'Claim your session photos & clips'}
          </h1>
          <p className="text-sm sm:text-base text-[#dff0e6] mt-3 max-w-xl leading-relaxed">
            {id
              ? 'Pindai QR di layar akhir bilik foto atau masukkan kode klaim untuk mengunduh strip HD, video bergerak, dan template IG Story 9:16.'
              : 'Scan the QR code at the photobooth or enter your claim code below to unlock your strip, motion clip, and 9:16 IG Story templates.'}
          </p>

          <div className="pp-ticket-card mt-7">
            <div className="pp-ticket-stub" aria-hidden="true">
              <QrCode size={30} />
              <span>PASS · QR</span>
            </div>
            <form onSubmit={handleSubmit} className="space-y-3 min-w-0">
              <div className="flex items-center justify-between gap-2">
                <label htmlFor="claim-token" className="text-sm font-bold text-[#17352f]">
                  {id ? 'Kode klaim atau tautan sesi' : 'Claim code or session link'}
                </label>
                <span className="px-2 py-0.5 rounded text-[10px] font-bold uppercase tracking-wider bg-[#84254f]/10 text-[#84254f] border border-[#84254f]/25">
                  QR · ID
                </span>
              </div>

              <div className="flex flex-col sm:flex-row gap-2">
                <input
                  id="claim-token"
                  name="claim-token"
                  type="text"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder={id ? 'Contoh: camsess_...' : 'e.g. camsess_...'}
                  className={`w-full sm:flex-1 min-w-0 min-h-[46px] h-11 px-3.5 py-2.5 rounded-md border-[1.5px] text-sm font-mono text-[#17352f] placeholder-[#5e7064] focus:outline-none transition-all ${
                    error
                      ? 'border-[#b52b4f] bg-[#fff4f5]'
                      : 'border-[#b49d6a] bg-[#fffaf0] focus:border-[#84254f]'
                  }`}
                />
                <button type="submit" className="pp-btn-sun h-11 px-5 shrink-0 cursor-pointer">
                  <span>{id ? 'Buka Galeri' : 'Open Gallery'}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>

              {error ? (
                <p role="alert" className="flex items-start gap-2 text-xs font-semibold text-[#781937] bg-[#fce4ea] border-[1.5px] border-[#b9365b] rounded-md p-2.5">
                  <AlertCircle className="w-4 h-4 text-[#b52b4f] shrink-0 mt-0.5" />
                  <span>{error}</span>
                </p>
              ) : (
                <p className="text-xs text-[#4b6156]">
                  {id
                    ? 'Bisa masukkan kode sesi langsung atau tempel URL lengkap dari QR struk.'
                    : 'Enter your session code or paste the full QR receipt URL.'}
                </p>
              )}
            </form>
          </div>

          <div className="mt-5 flex flex-wrap items-center justify-between gap-3 text-xs text-[#cfe4d8]">
            <div className="flex flex-wrap gap-2">
              <span className="px-2.5 py-1 rounded-full bg-[#fff5d1]/10 border border-[#fff5d1]/20 text-[#f9e4ab] font-semibold">
                {id ? 'Strip HD & GIF' : 'HD Strip & GIF'}
              </span>
              <span className="px-2.5 py-1 rounded-full bg-[#fff5d1]/10 border border-[#fff5d1]/20 text-[#f9e4ab] font-semibold">
                {id ? 'Template IG Story 9:16' : '9:16 IG Story'}
              </span>
            </div>
            <Link href="/" className="inline-flex items-center gap-1.5 font-bold text-[#fbd47b] hover:underline underline-offset-4">
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>{id ? 'Kembali ke beranda' : 'Back to home'}</span>
            </Link>
          </div>
        </div>
      </section>

      <main id="main-content" className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-8">
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          <div className="p-4 rounded-lg bg-[#fffaf0] border-[1.5px] border-[#c5b694] shadow-[3px_4px_0_#dccda6] flex items-start gap-3">
            <Camera className="w-4 h-4 text-[#84254f] shrink-0 mt-0.5" />
            <div>
              <strong className="block font-bold text-[#17352f]">{id ? '1. Selesai Foto' : '1. Finish Pose'}</strong>
              <span className="text-[#48625a] leading-relaxed">
                {id ? 'Pilih bingkai & filter PowerPlay 3.0 di bilik foto venue.' : 'Pick your PowerPlay 3.0 frame & filter at the booth.'}
              </span>
            </div>
          </div>
          <div className="p-4 rounded-lg bg-[#fffaf0] border-[1.5px] border-[#c5b694] shadow-[3px_4px_0_#dccda6] flex items-start gap-3">
            <QrCode className="w-4 h-4 text-[#174c48] shrink-0 mt-0.5" />
            <div>
              <strong className="block font-bold text-[#17352f]">{id ? '2. Pindai QR' : '2. Scan QR'}</strong>
              <span className="text-[#48625a] leading-relaxed">
                {id ? 'Arahkan kamera HP ke QR layar akhir atau struk cetak.' : 'Scan the QR code from the final screen or print.'}
              </span>
            </div>
          </div>
          <div className="p-4 rounded-lg bg-[#fffaf0] border-[1.5px] border-[#c5b694] shadow-[3px_4px_0_#dccda6] flex items-start gap-3">
            <Download className="w-4 h-4 text-[#643661] shrink-0 mt-0.5" />
            <div>
              <strong className="block font-bold text-[#17352f]">{id ? '3. Unduh & Story' : '3. Save & Story'}</strong>
              <span className="text-[#48625a] leading-relaxed">
                {id ? 'Pilih tema IG Story 9:16 & simpan seluruh berkas foto.' : 'Pick a 9:16 IG Story template & save all files.'}
              </span>
            </div>
          </div>
        </div>

        {/* Recent Claimed Photobooth Sessions on This Device */}
        {recentSessions.length > 0 && (
          <section className="bg-[#fffaf0] rounded-xl border-[1.5px] border-[#c5b694] p-6 sm:p-7 shadow-[4px_5px_0_#dccda6]">
            <div className="flex items-center gap-3 mb-5">
              <div className="w-10 h-10 rounded-lg bg-[#f6e7c5] border border-[#d5be8f] flex items-center justify-center text-[#84254f]">
                <History className="w-4 h-4" />
              </div>
              <div>
                <h2 className="font-display text-2xl text-[#17352f]">
                  {id ? 'Riwayat Sesi di Perangkat Ini' : 'Recent Sessions on This Device'}
                </h2>
                <p className="text-xs text-[#48625a]">
                  {id
                    ? 'Buka kembali sesi photobooth yang pernah Anda akses sebelumnya.'
                    : 'Re-open photobooth sessions you previously unlocked.'}
                </p>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              {recentSessions.map((item) => (
                <div
                  key={item.token}
                  className="p-4 rounded-lg border-[1.5px] border-[#d2be90] bg-[#fff3d1]/65 hover:bg-[#fff3d1] transition-colors flex items-center justify-between gap-3"
                >
                  <div className="min-w-0 flex-1">
                    <div className="flex items-center gap-2 mb-1">
                      <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-[#dcebd7] border border-[#96be92] text-[#214a32] text-[10px] font-bold">
                        <CheckCircle2 className="w-3 h-3" />
                        <span>{item.isUnlocked ? (id ? 'Terbuka' : 'Unlocked') : (id ? 'Tersimpan' : 'Saved')}</span>
                      </span>
                      <span className="text-[11px] font-mono text-[#48625a] truncate">
                        {new Date(item.savedAt).toLocaleDateString(id ? 'id-ID' : 'en-GB', {
                          day: 'numeric',
                          month: 'short',
                        })}
                      </span>
                    </div>
                    <h3 className="text-sm font-bold text-[#17352f] truncate">{item.eventTitle}</h3>
                    <p className="text-[11px] font-mono text-[#48625a] truncate mt-0.5">
                      {item.token.slice(0, 16)}…
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5 shrink-0">
                    <Link
                      href={`/c/${encodeURIComponent(item.token)}`}
                      className="h-9 px-3.5 rounded-md border-[1.5px] border-[#5b1c39] bg-[#84254f] hover:bg-[#9b305c] text-[#fff8dd] text-xs font-bold flex items-center gap-1 transition-colors"
                    >
                      <span>{id ? 'Buka' : 'Open'}</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </Link>
                    <button
                      type="button"
                      onClick={() => handleRemoveSession(item.token)}
                      className="h-9 w-9 rounded-md border border-[#bfa982] bg-[#fffaf0] hover:border-[#b9365b] text-[#48625a] hover:text-[#84254f] inline-flex items-center justify-center transition-colors cursor-pointer"
                      title={id ? 'Hapus dari riwayat perangkat' : 'Remove from device history'}
                      aria-label={id ? 'Hapus dari riwayat perangkat' : 'Remove from device history'}
                    >
                      <Trash2 className="w-3.5 h-3.5" />
                    </button>
                  </div>
                </div>
              ))}
            </div>
          </section>
        )}
      </main>
    </div>
  );
}
