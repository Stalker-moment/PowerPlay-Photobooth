'use client';

import React, { useState, useEffect } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  QrCode,
  ArrowRight,
  Camera,
  Images,
  Film,
  Download,
  Smartphone,
  ChevronRight,
} from 'lucide-react';
import ClientNavbar from '../components/Navbar';
import UserAuthModal from '../components/UserAuthModal';
import QuickFaceScanModal from '../components/QuickFaceScanModal';
import { useLanguage } from '../components/LanguageProvider';
import { User, getEvents, EventItem } from '../lib/api';

const tickerItems = [
  'Satu Irama',
  'Satu Suara',
  'Satu Warna',
  'PowerPlay 3.0',
  'Teknik Elektro UNS',
  'Portal Klaim Foto QR',
];

export default function ClientHomePage() {
  const router = useRouter();
  const { language } = useLanguage();
  const isId = language === 'id';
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
    <div className="min-h-screen bg-[#fff3d1] text-[#17352f] flex flex-col">
      <ClientNavbar
        user={user}
        onOpenAuth={() => setIsAuthOpen(true)}
        onOpenSelfie={handleOpenSelfie}
      />

      {/* Mint-Turquoise Sunburst Hero — Synchronized with Powerplay_web */}
      <section className="pp-hero-stage" aria-label="PowerPlay 3.0 Portal Foto">
        <div className="pp-sunburst" aria-hidden="true" />
        <div className="pp-screenprint" aria-hidden="true" />
        <div className="max-w-6xl w-full mx-auto px-4 sm:px-6 py-10 sm:py-14 relative z-10 space-y-8">
          <div className="max-w-2xl">
            <p className="pp-hero-kicker">
              <span className="pp-spark" aria-hidden="true" />
              <span>Teknik Elektro UNS</span>
              <span className="pp-kicker-rule" aria-hidden="true" />
              <span>{isId ? 'Portal Foto 2026' : 'Photo Portal 2026'}</span>
            </p>

            <h1 className="pp-hero-title">
              <span className="hero-line">{isId ? 'Momen Seru.' : 'Your Moments.'}</span>
              <span className="hero-line">{isId ? 'Siap Dibawa' : 'Ready To'}</span>
              <span className="hero-line">{isId ? 'Pulang.' : 'Keep.'}</span>
            </h1>

            <p className="pp-hero-desc">
              {isId
                ? 'Klaim hasil jepretan photobooth PowerPlay 3.0 lewat kode QR struk untuk mengunduh strip, video & IG Story 9:16, atau cari fotomu di galeri acara.'
                : 'Claim your PowerPlay 3.0 photobooth strip, motion clip & 9:16 IG Story via receipt QR, or browse official event galleries.'}
            </p>
          </div>

          {/* Perforated Ticket Claim + Deep-Teal Selfie Finder */}
          <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 items-stretch">
            <div className="lg:col-span-7 pp-ticket-card pp-ticket-on-hero">
              <div className="pp-ticket-stub" aria-hidden="true">
                <QrCode size={30} />
                <span>PASS · QR</span>
              </div>
              <div className="flex flex-col justify-between min-w-0">
                <div>
                  <span className="pp-eyebrow !text-xs">
                    {isId ? 'Klaim Hasil Photobooth' : 'Claim Photobooth Result'}
                  </span>
                  <p className="text-xs sm:text-sm text-[#48625a] mt-1 leading-relaxed">
                    {isId
                      ? 'Masukkan kode klaim dari layar akhir bilik foto atau tempel tautan QR struk Anda.'
                      : 'Enter the claim code from your booth receipt or paste your QR link.'}
                  </p>
                </div>

                <form onSubmit={handleClaimSubmit} className="mt-4 flex flex-col sm:flex-row gap-2.5">
                  <input
                    id="home-claim-token"
                    name="token"
                    type="text"
                    value={tokenInput}
                    onChange={(e) => setTokenInput(e.target.value)}
                    placeholder={isId ? 'Contoh: X577Khv5...' : 'e.g. X577Khv5...'}
                    className="w-full sm:flex-1 min-w-0 min-h-[46px] h-11 px-3.5 py-2.5 rounded-md border-[1.5px] border-[#b49d6a] bg-[#fffaf0] text-sm font-mono text-[#17352f] placeholder-[#5e7064] focus:border-[#84254f] focus:outline-none"
                  />
                  <button type="submit" className="pp-btn-sun h-11 px-5 shrink-0 cursor-pointer">
                    <span>{isId ? 'Buka foto' : 'Open'}</span>
                    <ArrowRight className="w-4 h-4" />
                  </button>
                </form>
              </div>
            </div>

            <div className="lg:col-span-5 pp-teal-band !py-5 !px-6 rounded-[10px] border-[1.5px] border-[#0e3332] shadow-[6px_7px_0_#0e3332] flex flex-col justify-between">
              <div className="relative z-10">
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.14em] text-[#f7c65b]">
                  <Camera className="w-3.5 h-3.5" />
                  <span>{isId ? 'Pencarian Wajah AI' : 'AI Face Finder'}</span>
                </span>
                <h2 className="font-display text-2xl text-[#fff6d1] mt-1 leading-tight">
                  {isId ? 'Cari Foto Lewat Swafoto' : 'Find Photos by Selfie'}
                </h2>
                <p className="text-xs sm:text-[13px] text-[#dff0e6] mt-1.5 leading-relaxed">
                  {isId
                    ? 'Ambil satu swafoto singkat untuk menemukan semua foto Anda di galeri acara tanpa mencari satu per satu.'
                    : 'Take one quick selfie to discover photos you appear in across official event galleries.'}
                </p>
              </div>

              <div className="mt-4 relative z-10">
                <button
                  type="button"
                  onClick={handleOpenSelfie}
                  className="pp-btn-sun w-full cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>{isId ? 'Mulai Cari Foto Saya' : 'Find My Photos'}</span>
                </button>
              </div>
            </div>
          </div>
        </div>
        <div className="pp-stage-edge" aria-hidden="true" />
      </section>

      {/* Festival Ticker Marquee */}
      <div className="pp-festival-ticker" aria-hidden="true">
        <div className="pp-ticker-track">
          {[0, 1].map((dup) => (
            <div className="pp-ticker-group" key={dup}>
              {tickerItems.map((item) => (
                <span className="pp-ticker-item" key={`${dup}-${item}`}>
                  <span className="pp-spark" />
                  {item}
                </span>
              ))}
            </div>
          ))}
        </div>
      </div>

      <main id="main-content" className="flex-1 max-w-6xl w-full mx-auto px-4 sm:px-6 py-9 sm:py-12 space-y-10">
        {/* Feature Highlights Grid */}
        <section className="grid grid-cols-2 sm:grid-cols-4 gap-4">
          {[
            {
              icon: Film,
              accent: 'bg-[#84254f]/12 text-[#84254f] border-[#84254f]/25',
              title: isId ? 'Video Strip 30 FPS' : '30 FPS Video Strip',
              desc: isId ? 'Gerak mulus sinkron' : 'Smooth synchronized motion',
            },
            {
              icon: Images,
              accent: 'bg-[#174c48]/12 text-[#174c48] border-[#174c48]/25',
              title: isId ? 'Filter & Original' : 'Filtered & Original',
              desc: isId ? 'Dua versi resolusi penuh' : 'Both clean & styled copies',
            },
            {
              icon: Smartphone,
              accent: 'bg-[#f5c65f]/30 text-[#7a4b12] border-[#c89a39]/40',
              title: isId ? 'Story 9:16 Siap Unggah' : 'Ready 9:16 Stories',
              desc: isId ? 'Pas tanpa crop manual' : 'Zero-crop vertical poster',
            },
            {
              icon: Download,
              accent: 'bg-[#643661]/12 text-[#643661] border-[#643661]/25',
              title: isId ? 'Unduh Arsip ZIP' : 'Full ZIP Archive',
              desc: isId ? 'Simpan semua dalam sekali klik' : 'Save everything in one file',
            },
          ].map((item, i) => (
            <div
              key={i}
              className="bg-[#fffaf0] rounded-lg border-[1.5px] border-[#c5b694] p-4 sm:p-5 shadow-[3px_4px_0_#dccda6] flex flex-col items-start gap-2.5"
            >
              <div className={`w-9 h-9 rounded-md border flex items-center justify-center ${item.accent}`}>
                <item.icon className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-[#17352f]">{item.title}</h3>
                <p className="text-[11px] text-[#48625a] mt-0.5 leading-snug">{item.desc}</p>
              </div>
            </div>
          ))}
        </section>

        {/* Featured Events Section */}
        <section className="space-y-5">
          <div className="flex items-end justify-between gap-4">
            <div>
              <span className="pp-eyebrow !text-xs">
                <span className="pp-spark !w-3 !h-3" aria-hidden="true" />
                {isId ? 'DOKUMENTASI RESMI' : 'OFFICIAL COVERAGE'}
              </span>
              <h2 className="font-display text-3xl sm:text-4xl text-[#17352f] tracking-tight mt-1">
                {isId ? 'Jelajahi Galeri Acara' : 'Explore Event Galleries'}
              </h2>
              <p className="text-xs sm:text-sm text-[#48625a] mt-1">
                {isId ? 'Dokumentasi foto dan video resmi dari rangkaian acara PowerPlay 3.0' : 'Official photo and video coverage from recent events'}
              </p>
            </div>

            <Link
              href="/events"
              className="inline-flex items-center gap-1 text-xs sm:text-sm font-bold text-[#84254f] hover:underline underline-offset-4 shrink-0"
            >
              <span>{isId ? 'Lihat Semua' : 'View All'}</span>
              <ChevronRight className="w-4 h-4" />
            </Link>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 gap-5">
            {events.length > 0 ? (
              events.map((evt) => (
                <Link
                  key={evt.id}
                  href={`/events/${evt.slug}`}
                  className="group bg-[#fffaf0] rounded-lg border-[1.5px] border-[#4c4033] overflow-hidden shadow-[4px_5px_0_#d6c297] hover:shadow-[6px_7px_0_#c6ae7f] hover:-translate-y-0.5 transition-all flex flex-col"
                >
                  <div className="aspect-[16/10] bg-gradient-to-br from-[#174c48] via-[#205f58] to-[#643661] overflow-hidden relative">
                    {evt.coverUrl ? (
                      <img
                        src={evt.coverUrl}
                        alt={evt.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-[#fff5d1]">
                        <Camera className="w-8 h-8 text-[#f7c65b]" />
                        <span className="font-mono text-[10px] tracking-[0.14em] uppercase">POWERPLAY GALLERY</span>
                      </div>
                    )}
                    <span className="absolute bottom-2.5 left-2.5 px-2.5 py-1 rounded-md bg-[#17352f]/85 text-[#fff6d1] text-[10px] font-mono font-semibold border border-[#fff5d1]/30">
                      {(evt as any)._count?.media ?? (evt as any).mediaCount ?? 0} Media
                    </span>
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <h3 className="font-display text-xl text-[#17352f] group-hover:text-[#84254f] transition-colors line-clamp-1">
                        {evt.title}
                      </h3>
                      <p className="text-xs text-[#48625a] mt-1 line-clamp-2 leading-relaxed">
                        {evt.description || (isId ? 'Galeri dokumentasi momen seru acara PowerPlay 3.0.' : 'Event documentation memory gallery.')}
                      </p>
                    </div>

                    <div className="mt-4 pt-3 border-t border-[#d8c79d] flex items-center justify-between text-xs text-[#48625a]">
                      <span className="font-mono text-[11px]">
                        {evt.date
                          ? new Date(evt.date).toLocaleDateString(isId ? 'id-ID' : 'en-GB', {
                            day: 'numeric',
                            month: 'short',
                            year: 'numeric',
                          })
                          : 'PowerPlay 3.0'}
                      </span>
                      <span className="font-bold text-[#84254f] inline-flex items-center gap-1">
                        {isId ? 'Buka' : 'Open'} <ArrowRight className="w-3.5 h-3.5" />
                      </span>
                    </div>
                  </div>
                </Link>
              ))
            ) : (
              <div className="col-span-full py-12 text-center bg-[#fffaf0] rounded-lg border-[1.5px] border-dashed border-[#bfa982] p-6">
                <Images className="w-8 h-8 text-[#48625a]/60 mx-auto mb-2.5" />
                <p className="text-sm text-[#48625a] font-medium">
                  {isId ? 'Belum ada acara publik yang ditampilkan.' : 'No public events available yet.'}
                </p>
                <Link href="/c" className="pp-primary mt-4 !min-h-[42px] text-xs">
                  <QrCode className="w-4 h-4" />
                  <span>{isId ? 'Klaim Kode Photobooth Anda' : 'Claim Your Photobooth Code'}</span>
                </Link>
              </div>
            )}
          </div>
        </section>
      </main>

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
