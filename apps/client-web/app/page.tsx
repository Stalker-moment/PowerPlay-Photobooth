'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Sparkles, QrCode, ArrowRight, Camera, Images, ShieldCheck, Film,
  Download, Search, Heart, Smartphone, CheckCircle2, ChevronRight
} from 'lucide-react';
import ClientNavbar from '../components/Navbar';
import UserAuthModal from '../components/UserAuthModal';
import QuickFaceScanModal from '../components/QuickFaceScanModal';
import { useLanguage } from '../components/LanguageProvider';
import { User, getEvents, EventItem } from '../lib/api';

export default function ClientHomePage() {
  const router = useRouter();
  const { language } = useLanguage();
  const [user, setUser] = useState<User | null>(null);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isSelfieOpen, setIsSelfieOpen] = useState(false);
  const [tokenInput, setTokenInput] = useState('');
  const [events, setEvents] = useState<EventItem[]>([]);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('event_user');
      if (saved) setUser(JSON.parse(saved));
    } catch {
      localStorage.removeItem('event_user');
    }

    const handleAuth = (e: any) => setUser(e.detail || null);
    window.addEventListener('auth-changed', handleAuth);

    // Fetch featured public events
    getEvents()
      .then((items) => {
        if (Array.isArray(items)) setEvents(items.slice(0, 6));
      })
      .catch(() => {});

    return () => window.removeEventListener('auth-changed', handleAuth);
  }, []);

  const handleOpenSelfie = () => {
    if (!user) {
      setIsAuthOpen(true);
    } else {
      setIsSelfieOpen(true);
    }
  };

  const handleClaimSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    const cleaned = tokenInput.trim();
    if (!cleaned) return;
    let token = cleaned;
    if (cleaned.includes('/c/')) {
      token = cleaned.split('/c/')[1].split('?')[0].split('/')[0];
    }
    router.push(`/c/${token}`);
  };

  return (
    <div className="min-h-screen bg-[#FFF5DC] text-[#233958] flex flex-col">
      <ClientNavbar
        user={user}
        onOpenAuth={() => setIsAuthOpen(true)}
        onOpenSelfie={handleOpenSelfie}
      />

      <main className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-8 sm:py-12 space-y-12">
        {/* Hero Section */}
        <section className="bg-white rounded-3xl border-3 border-[#233958] p-6 sm:p-10 md:p-12 shadow-[8px_8px_0_#233958] relative overflow-hidden">
          <div className="absolute top-0 right-0 -mr-16 -mt-16 w-64 h-64 rounded-full bg-[#FFCF36]/20 pointer-events-none blur-2xl" />

          <div className="max-w-2xl relative z-10 space-y-4">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full border-2 border-[#233958] bg-[#FFCF36] text-[#233958] text-xs font-mono font-black uppercase tracking-wider shadow-[2px_2px_0_#233958]">
              <Sparkles className="w-3.5 h-3.5 text-[#233958]" />
              <span>POWERPLAY 3.0 · GUEST & PARTICIPANT PORTAL</span>
            </div>

            <h1 className="text-3xl sm:text-4xl md:text-5xl font-black text-[#233958] tracking-tight leading-tight">
              {language === 'id' ? (
                <>
                  Momen Seru Anda, <br />
                  <span className="text-[#233958] underline decoration-[#FFCF36] decoration-4">Siap Disimpan.</span>
                </>
              ) : (
                <>
                  Your Event Memories, <br />
                  <span className="text-[#233958] underline decoration-[#FFCF36] decoration-4">Ready To Keep.</span>
                </>
              )}
            </h1>

            <p className="text-xs sm:text-sm font-bold text-[#233958]/80 leading-relaxed max-w-xl">
              {language === 'id'
                ? 'Klaim hasil jepretan photobooth lewat kode QR struk Anda, atau temukan seluruh dokumentasi acara dengan pencarian wajah cerdas berbasis kecerdasan buatan.'
                : 'Claim your photobooth photos using the QR code on your printed receipt, or discover all your event memories instantly with smart AI face search.'}
            </p>
          </div>

          {/* Quick Token Claim Bar & Selfie Trigger */}
          <div className="mt-8 pt-8 border-t-2 border-[#233958]/15 grid grid-cols-1 md:grid-cols-2 gap-5">
            {/* Action 1: QR Claim */}
            <div className="bg-[#FFF5DC] rounded-2xl border-2 border-[#233958] p-5 shadow-[4px_4px_0_#233958] flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-8 h-8 rounded-lg bg-[#233958] text-[#FFCF36] flex items-center justify-center font-bold">
                    <QrCode className="w-4 h-4" />
                  </div>
                  <h3 className="text-sm font-black text-[#233958] uppercase tracking-wide">
                    {language === 'id' ? 'Klaim Hasil Photobooth' : 'Claim Photobooth Result'}
                  </h3>
                </div>
                <p className="text-[11px] font-bold text-[#233958]/70">
                  {language === 'id'
                    ? 'Masukkan token unik dari struk cetak Anda:'
                    : 'Enter the unique claim token from your receipt:'}
                </p>
              </div>

              <form onSubmit={handleClaimSubmit} className="mt-3.5 flex gap-2">
                <input
                  type="text"
                  value={tokenInput}
                  onChange={(e) => setTokenInput(e.target.value)}
                  placeholder="Kode token (misal: X577Khv5...)"
                  className="flex-1 px-3.5 py-2.5 rounded-xl border-2 border-[#233958] bg-white text-xs font-mono font-bold text-[#233958] placeholder-[#233958]/40 shadow-2xs focus:outline-none"
                />
                <button
                  type="submit"
                  className="px-4 py-2.5 rounded-xl border-2 border-[#233958] bg-[#FFCF36] hover:bg-[#f5c123] text-[#233958] text-xs font-black uppercase tracking-wider shadow-[2px_2px_0_#233958] transition-all flex items-center justify-center gap-1 cursor-pointer shrink-0"
                >
                  <span>{language === 'id' ? 'Buka' : 'Open'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </form>
            </div>

            {/* Action 2: Face Search */}
            <div className="bg-[#233958] text-white rounded-2xl border-2 border-[#233958] p-5 shadow-[4px_4px_0_#233958] flex flex-col justify-between">
              <div>
                <div className="flex items-center gap-2 mb-2">
                  <div className="w-8 h-8 rounded-lg bg-[#FFCF36] text-[#233958] flex items-center justify-center font-bold">
                    <Sparkles className="w-4 h-4" />
                  </div>
                  <h3 className="text-sm font-black text-white uppercase tracking-wide">
                    {language === 'id' ? 'Cari Foto dengan Wajah' : 'AI Face Search with Selfie'}
                  </h3>
                </div>
                <p className="text-[11px] font-bold text-gray-200">
                  {language === 'id'
                    ? 'Ambil swafoto kilat untuk menemukan foto Anda di seluruh galeri acara tanpa mencari satu per satu.'
                    : 'Take a quick selfie to discover all event photos containing your face in seconds.'}
                </p>
              </div>

              <div className="mt-4">
                <button
                  type="button"
                  onClick={handleOpenSelfie}
                  className="w-full py-2.5 px-4 rounded-xl border-2 border-white/60 bg-[#FFCF36] hover:bg-[#f5c123] text-[#233958] text-xs font-black uppercase tracking-wider shadow-[2px_2px_0_#000] transition-all flex items-center justify-center gap-2 cursor-pointer"
                >
                  <Camera className="w-4 h-4 text-[#233958]" />
                  <span>{language === 'id' ? 'Mulai Pindai Wajah' : 'Start Face Search'}</span>
                </button>
              </div>
            </div>
          </div>
        </section>

        {/* Feature Highlights Grid */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            {
              icon: Film,
              title: language === 'id' ? 'Video Strip 30 FPS' : '30 FPS Video Strip',
              desc: language === 'id' ? 'Gerak mulus sinkron' : 'Smooth synchronized motion',
            },
            {
              icon: Images,
              title: language === 'id' ? 'Dual Asset (HD & Clean)' : 'Dual Asset (HD & Clean)',
              desc: language === 'id' ? 'Tersedia filter & original' : 'Filtered & clean versions',
            },
            {
              icon: Smartphone,
              title: language === 'id' ? 'Instagram Story 9:16' : 'Instagram Story 9:16',
              desc: language === 'id' ? 'Pas tanpa perlu crop' : 'Zero-crop vertical poster',
            },
            {
              icon: Download,
              title: language === 'id' ? 'Arsip Master ZIP' : 'Master ZIP Archive',
              desc: language === 'id' ? 'Unduh semua berkas penuh' : 'Full resolution bundle',
            },
          ].map((item, i) => (
            <div
              key={i}
              className="bg-white rounded-2xl border-2 border-[#233958] p-4 shadow-[3px_3px_0_#233958] text-center flex flex-col items-center justify-center"
            >
              <div className="w-10 h-10 rounded-xl bg-[#FFF5DC] border-2 border-[#233958] flex items-center justify-center mb-2.5">
                <item.icon className="w-5 h-5 text-[#233958]" />
              </div>
              <h4 className="text-xs font-black text-[#233958]">{item.title}</h4>
              <p className="text-[10px] font-bold text-[#233958]/70 mt-0.5">{item.desc}</p>
            </div>
          ))}
        </section>

        {/* Featured Events Section */}
        <section className="space-y-4">
          <div className="flex items-center justify-between">
            <div>
              <h2 className="text-lg sm:text-xl font-black text-[#233958]">
                {language === 'id' ? 'Jelajahi Galeri Acara' : 'Explore Event Galleries'}
              </h2>
              <p className="text-xs font-bold text-[#233958]/70">
                {language === 'id' ? 'Temukan foto dokumentasi dari berbagai acara resmi' : 'Browse photos documented from official events'}
              </p>
            </div>

            <Link
              href="/events"
              className="inline-flex items-center gap-1 text-xs font-black text-[#233958] hover:underline uppercase tracking-wide"
            >
              <span>{language === 'id' ? 'Lihat Semua' : 'View All'}</span>
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5">
            {events.length > 0 ? (
              events.map((evt) => (
                <Link
                  key={evt.id}
                  href={`/events/${evt.slug}`}
                  className="group bg-white rounded-2xl border-2 sm:border-3 border-[#233958] overflow-hidden shadow-[4px_4px_0_#233958] hover:shadow-[6px_6px_0_#233958] hover:translate-y-[-2px] transition-all flex flex-col"
                >
                  <div className="aspect-[16/10] bg-[#233958]/10 overflow-hidden relative">
                    {evt.coverUrl ? (
                      <img
                        src={evt.coverUrl}
                        alt={evt.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex items-center justify-center text-4xl bg-[#FFCF36]/20">
                        📸
                      </div>
                    )}
                    <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-[#FFCF36] border border-[#233958] text-[#233958] text-[9px] font-mono font-black uppercase">
                      {(evt as any)._count?.media ?? (evt as any).mediaCount ?? '✦'} Media
                    </span>
                  </div>

                  <div className="p-4 flex-1 flex flex-col justify-between">
                    <div>
                      <h3 className="text-sm font-black text-[#233958] group-hover:text-[#5076AE] transition-colors line-clamp-1">
                        {evt.title}
                      </h3>
                      <p className="text-[11px] font-bold text-[#233958]/70 mt-1 line-clamp-2">
                        {evt.description || (language === 'id' ? 'Galeri dokumentasi momen seru acara.' : 'Event documentation memory gallery.')}
                      </p>
                    </div>

                    <div className="mt-3 pt-3 border-t border-[#233958]/15 flex items-center justify-between text-[10px] font-mono font-bold text-[#233958]/70">
                      <span>{evt.date ? new Date(evt.date).toLocaleDateString(language === 'id' ? 'id-ID' : 'en-GB', { day: 'numeric', month: 'short', year: 'numeric' }) : 'CAM. Event'}</span>
                      <span className="text-[#233958] font-black group-hover:translate-x-1 transition-transform">Lihat Galeri ➔</span>
                    </div>
                  </div>
                </Link>
              ))
            ) : (
              <div className="col-span-full py-12 text-center bg-white rounded-2xl border-2 border-[#233958] p-6 shadow-[3px_3px_0_#233958]">
                <Images className="w-8 h-8 text-[#233958]/40 mx-auto mb-2" />
                <p className="text-xs font-bold text-[#233958]/70">
                  {language === 'id' ? 'Belum ada acara publik yang ditampilkan.' : 'No public events available yet.'}
                </p>
                <Link
                  href="/c"
                  className="mt-3 inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border-2 border-[#233958] bg-[#FFCF36] text-[#233958] text-xs font-black uppercase tracking-wider shadow-[2px_2px_0_#233958]"
                >
                  <QrCode className="w-3.5 h-3.5" />
                  <span>{language === 'id' ? 'Klaim Kode Photobooth Anda' : 'Claim Your Photobooth Code'}</span>
                </Link>
              </div>
            )}
          </div>
        </section>
      </main>

      {/* Modals */}
      <UserAuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        onSuccess={() => {
          try {
            const saved = localStorage.getItem('event_user');
            if (saved) setUser(JSON.parse(saved));
          } catch {}
          setIsAuthOpen(false);
        }}
      />

      {user && (
        <QuickFaceScanModal
          isOpen={isSelfieOpen}
          onClose={() => setIsSelfieOpen(false)}
          user={user}
          onSuccess={(updatedUser) => {
            setUser(updatedUser);
            setIsSelfieOpen(false);
            router.push('/gallery');
          }}
        />
      )}
    </div>
  );
}

