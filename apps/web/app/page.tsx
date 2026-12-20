'use client';

import { useLanguage } from '../components/LanguageProvider';
import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ArrowRight,
  ArrowUpRight,
  Camera,
  QrCode,
  Images,
  Pause,
  Play,
  ShieldCheck,
} from 'lucide-react';
import Navbar from '../components/Navbar';
import UserAuthModal from '../components/UserAuthModal';
import CamBoothModal from '../components/CamBoothModal';
import BoothEntryModal from '../components/BoothEntryModal';
import { User } from '../lib/api';
import { useStudioMotion } from '../components/useStudioMotion';

const tickerItems = [
  'Satu Irama',
  'Satu Suara',
  'Satu Warna',
  'PowerPlay 3.0',
  'Teknik Elektro UNS',
  'Bilik Foto & Galeri',
];

const moments = [
  {
    image: 'night',
    titleId: 'Malam puncak panggung.',
    titleEn: 'One more song.',
    categoryId: 'SUASANA ACARA',
    categoryEn: 'ON STAGE',
    number: '01',
    altId: 'Foto bersama The Performers PowerPlay 3.0 mengenakan busana tema Betawi',
    altEn: 'Group photo of PowerPlay 3.0 The Performers in Betawi-themed outfits',
  },
  {
    image: 'friends',
    titleId: 'Rame bareng temen.',
    titleEn: 'Your kind of people.',
    categoryId: 'DI SELA ACARA',
    categoryEn: 'BETWEEN MOMENTS',
    number: '02',
    altId: 'Foto bersama Divisi Humas PowerPlay 3.0 tersenyum santai',
    altEn: 'Group photo of PowerPlay 3.0 PR division smiling together',
  },
  {
    image: 'gathering',
    titleId: 'Kenangan gak luntur.',
    titleEn: 'A night to keep.',
    categoryId: 'SERU-SERUAN',
    categoryEn: 'ALL TOGETHER',
    number: '03',
    altId: 'Foto bersama angkatan Teknik Elektro UNS di depan Fakultas Teknik',
    altEn: 'Full cohort group photo of Teknik Elektro UNS at the Faculty of Engineering gate',
  },
];

export default function HomePage() {
  const router = useRouter();
  const { t, language } = useLanguage();
  const isId = language === 'id';

  const [user, setUser] = useState<User | null>(null);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isEntryModalOpen, setIsEntryModalOpen] = useState(false);
  const [isBoothOpen, setIsBoothOpen] = useState(false);
  const [boothMode, setBoothMode] = useState<'MODEL_1' | 'MODEL_2'>('MODEL_1');
  const pendingBooth = useRef(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const [motionPaused, setMotionPaused] = useState(false);
  useStudioMotion(rootRef, motionPaused);

  useEffect(() => {
    try {
      const saved = localStorage.getItem('event_user');
      if (saved) setUser(JSON.parse(saved));
    } catch {
      localStorage.removeItem('event_user');
    }

    const handleAuth = (e: any) => {
      setUser(e.detail || null);
    };
    window.addEventListener('auth-changed', handleAuth);
    return () => window.removeEventListener('auth-changed', handleAuth);
  }, []);

  const openBooth = () => {
    router.push('/photobooth');
  };

  const handleStartSession = (selectedMode: 'MODEL_1' | 'MODEL_2') => {
    setBoothMode(selectedMode);
    setIsEntryModalOpen(false);
    setIsBoothOpen(true);
  };

  const canManage = user?.role === 'ADMIN' || user?.role === 'ORGANIZER';

  return (
    <div ref={rootRef} className={`powerplay-event studio-home${motionPaused ? ' motion-paused' : ''}`}>
      <Navbar user={user} onOpenAuth={() => setIsAuthOpen(true)} onOpenSelfie={openBooth} />

      <main id="main-content">
        {/* Mint-Turquoise Sunburst Hero — Synchronized with Powerplay_web */}
        <section className="pp-hero-stage" aria-label="PowerPlay 3.0 Photobooth">
          <div className="pp-sunburst" aria-hidden="true" />
          <div className="pp-screenprint" aria-hidden="true" />
          <div className="pp-hero-grid">
            <div className="hero-copy">
              <p className="pp-hero-kicker">
                <span className="pp-spark" aria-hidden="true" />
                <span>Teknik Elektro UNS</span>
                <span className="pp-kicker-rule" aria-hidden="true" />
                <span>2026</span>
              </p>

              <h1 className="pp-hero-title">
                <span className="hero-line">{isId ? 'Satu Gaya.' : 'One Style.'}</span>
                <span className="hero-line">{isId ? 'Satu Cerita.' : 'One Story.'}</span>
                <span className="hero-line">PowerPlay 3.0.</span>
              </h1>

              <p className="pp-hero-desc">
                {isId
                  ? 'Abadikan momen PowerPlay 3.0 di bilik foto, pindai QR untuk bawa pulang strip cetak, video bergerak, & IG Story 9:16, atau jelajahi galeri resmi acara.'
                  : 'Capture your PowerPlay 3.0 moments at our photo booth, scan QR for print strips, motion clips & 9:16 IG Stories, or explore official event galleries.'}
              </p>

              <div className="pp-hero-actions">
                {user?.role === 'ADMIN' ? (
                  <button type="button" onClick={openBooth} className="studio-button">
                    <Camera size={18} />
                    <span>{t('Open photo booth')}</span>
                    <ArrowUpRight size={17} />
                  </button>
                ) : (
                  <Link className="studio-button" href="/c">
                    <QrCode size={18} />
                    <span>{isId ? 'Klaim Foto QR' : 'Claim QR'}</span>
                    <ArrowUpRight size={17} />
                  </Link>
                )}
                <Link className="studio-button studio-button-outline" href="/events">
                  <Images size={18} />
                  <span>{isId ? 'Galeri Acara' : 'Event Gallery'}</span>
                </Link>
                <Link className="pp-hero-link" href="/ui">
                  <span>{isId ? 'Lihat Bingkai' : 'Explore Frames'}</span>
                  <ArrowRight size={15} />
                </Link>
              </div>

              <dl className="pp-hero-meta" aria-label={isId ? 'Keunggulan bilik foto' : 'Booth highlights'}>
                <div>
                  <dt>{isId ? 'Koleksi bingkai' : 'Frame styles'}</dt>
                  <dd>{isId ? '30 tema PowerPlay' : '30 studio frames'}</dd>
                </div>
                <div>
                  <dt>{isId ? 'Kamera & cetak' : 'Capture & print'}</dt>
                  <dd>{isId ? 'DSLR Sony & QR instan' : 'Sony DSLR & instant QR'}</dd>
                </div>
                <div>
                  <dt>{isId ? 'Format siap unggah' : 'Shareable output'}</dt>
                  <dd>{isId ? 'Strip, Video & Story 9:16' : 'Strip, Video & 9:16 Story'}</dd>
                </div>
              </dl>
            </div>

            {/* Warm Screenprint Poster Booth Stage */}
            <div className="pp-lenong-stage" data-motion-visual>
              <div className="pp-lenong-stage-top">
                <div className="pp-palette-bar" aria-hidden="true" />
              </div>

              <img
                src="/event/confetti-1.png"
                alt=""
                aria-hidden="true"
                className="absolute top-6 right-5 w-14 sm:w-16 h-auto opacity-85 pointer-events-none select-none"
              />
              <img
                src="/event/bunga.png"
                alt=""
                aria-hidden="true"
                className="pp-lenong-bunga-spin absolute top-8 left-4 w-11 sm:w-12 h-auto opacity-90 pointer-events-none select-none"
              />
              <img
                src="/event/bunga.png"
                alt=""
                aria-hidden="true"
                className="pp-lenong-bunga-spin absolute bottom-12 right-4 w-9 sm:w-11 h-auto opacity-85 pointer-events-none select-none"
              />

              <img
                src="/event/powerplay-logo.png"
                alt="PowerPlay 3.0"
                className="relative z-10 w-48 sm:w-56 h-auto object-contain drop-shadow-[3px_6px_0_rgba(67,37,72,0.45)] mb-1"
              />

              <img
                src="/photos/studio/booth-reference.png"
                alt={isId ? 'Bilik foto PowerPlay 3.0 dengan contoh photostrip' : 'PowerPlay 3.0 photo booth with sample strips'}
                fetchPriority="high"
                className="relative z-10 w-full max-w-[315px] h-auto object-contain drop-shadow-[0_10px_18px_rgba(91,28,57,0.22)]"
              />

              <div className="relative z-10 flex flex-wrap items-center justify-center gap-2 mt-2">
                <span className="pp-stage-badge">
                  {isId ? 'BILIK FOTO · POWERPLAY 3.0' : 'PHOTO BOOTH · POWERPLAY 3.0'}
                </span>
                <button
                  type="button"
                  onClick={() => setMotionPaused(!motionPaused)}
                  aria-pressed={motionPaused}
                  aria-label={motionPaused ? t('Resume animations') : t('Pause animations')}
                  className="pp-motion-pill"
                >
                  {motionPaused ? <Play size={11} /> : <Pause size={11} />}
                  <span>{motionPaused ? t('Resume motion') : t('Pause motion')}</span>
                </button>
              </div>
            </div>
          </div>
          <div className="pp-stage-edge" aria-hidden="true" />
        </section>

        {/* Festival Ticker Marquee (1:1 Match with Powerplay_web) */}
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

        {/* 3 Entry Cards: Klaim QR, Galeri Acara, Koleksi Bingkai (Public-Safe) */}
        <section className="pp-platforms" aria-label="PowerPlay features">
          <Link href="/c">
            <span>01 / {isId ? 'KLAIM QR & STORY' : 'QR CLAIM & STORY'}</span>
            <h2>{isId ? 'Tebus momen lo.' : 'Claim your memories.'}</h2>
            <p>
              {isId
                ? 'Sudah foto di booth? Masukkan kode QR atau pindai struk untuk mengunduh foto satuan, video strip, & IG Story 9:16.'
                : 'Already snapped at the booth? Unlock your session photos, animated clips, and 9:16 IG Stories.'}
            </p>
            <strong>{isId ? 'Buka Klaim Foto' : 'Open Claim Page'} <ArrowUpRight size={15} /></strong>
          </Link>

          <Link href="/events">
            <span>02 / {isId ? 'GALERI ACARA' : 'EVENT GALLERY'}</span>
            <h2>{isId ? 'Cari foto panggung.' : 'Find event photos.'}</h2>
            <p>
              {isId
                ? 'Jelajahi dokumentasi resmi dari tim media PowerPlay Teknik Elektro UNS atau temukan wajahmu secara cepat.'
                : 'Browse official event photography and find photos and videos you appear in.'}
            </p>
            <strong>{isId ? 'Lihat Galeri Acara' : 'Browse Events'} <ArrowUpRight size={15} /></strong>
          </Link>

          <Link href="/ui">
            <span>03 / {isId ? 'KOLEKSI BINGKAI' : 'FRAME GALLERY'}</span>
            <h2>{isId ? 'Intip 30 tema bingkai.' : 'Explore 30 frame styles.'}</h2>
            <p>
              {isId
                ? 'Lihat koleksi bingkai khas PowerPlay 3.0 mulai dari strip klasik, 4R, hingga kolase poster A5 sebelum berfoto di booth.'
                : 'Preview all 30 PowerPlay 3.0 frame themes from classic strips and 4R cards to A5 poster collages.'}
            </p>
            <strong>{isId ? 'Lihat Koleksi Bingkai' : 'Explore Frames'} <ArrowUpRight size={15} /></strong>
          </Link>
        </section>

        {/* Staff/Admin Quick Bar — ONLY visible to authenticated ADMIN / ORGANIZER */}
        {canManage && (
          <section className="studio-container pb-8">
            <div className="pp-staff-banner p-5 sm:p-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
              <div className="flex items-center gap-3.5">
                <div className="w-11 h-11 rounded-lg bg-[#f6e7c5] border border-[#d5be8f] text-[#84254f] flex items-center justify-center shrink-0">
                  <ShieldCheck size={20} />
                </div>
                <div>
                  <p className="text-sm font-bold text-[#17352f]">
                    {isId ? 'Area Panitia & Operator Bilik Foto' : 'Organiser & Booth Operator Workspace'}
                  </p>
                  <p className="text-xs sm:text-[13px] text-[#48625a] mt-0.5 leading-relaxed">
                    {isId
                      ? 'Jalankan bilik foto, atur kamera & printer, cetak ulang, tarif sesi, dan unggah foto acara.'
                      : 'Launch the photo booth, configure hardware, reprint receipts, pricing, and upload event media.'}
                  </p>
                </div>
              </div>
              <div className="grid grid-cols-1 sm:flex sm:flex-wrap items-center gap-2.5 w-full sm:w-auto">
                {user?.role === 'ADMIN' && (
                  <Link
                    href="/photobooth"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-md border-[1.5px] border-[#5b1c39] bg-[#84254f] text-[#fff8dd] text-xs font-bold hover:bg-[#9b305c] shadow-[2px_3px_0_#5b1c39] transition-all whitespace-nowrap"
                  >
                    <Camera size={14} />
                    <span>{isId ? 'Buka Bilik Foto' : 'Open Booth'}</span>
                    <ArrowUpRight size={14} />
                  </Link>
                )}
                {user?.role === 'ADMIN' && (
                  <Link
                    href="/portal"
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-md border-[1.5px] border-[#0e3332] bg-[#174c48] text-[#fff8dd] text-xs font-bold hover:bg-[#1f635e] shadow-[2px_3px_0_#0e3332] transition-all whitespace-nowrap"
                  >
                    <span>{isId ? 'Panel Admin Kiosk' : 'Admin Kiosk Panel'}</span>
                    <ArrowUpRight size={14} />
                  </Link>
                )}
                <Link
                  href="/organizer"
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-md border-[1.5px] border-[#9e8863] bg-[#fff9e5] hover:bg-[#f5e2b5] text-[#17352f] text-xs font-bold transition-colors whitespace-nowrap"
                >
                  <Images size={14} className="text-[#84254f]" />
                  <span>{isId ? 'Studio Panitia' : 'Organiser Studio'}</span>
                </Link>
              </div>
            </div>
          </section>
        )}

        {/* Inspirasi Suasana */}
        <section id="moments" className="moments-section">
          <div className="section-heading" data-reveal>
            <div>
              <span className="studio-kicker">
                <span className="pp-spark !w-3.5 !h-3.5" aria-hidden="true" />
                {isId ? 'SUASANA FESTIVAL POWERPLAY' : 'THE EVENT EDIT'}
              </span>
              <h2>
                {isId ? 'Momen seru,' : 'Good moments,'}{' '}
                <em>{isId ? 'bareng orang terdekat.' : 'great company.'}</em>
              </h2>
            </div>
            <Link href="/events" className="studio-text-link">
              {t('View event gallery')} <ArrowUpRight size={18} />
            </Link>
          </div>

          <div className="moment-grid">
            {moments.map((moment) => (
              <Link key={moment.number} href="/events" className={`moment-item moment-${moment.number}`} data-reveal>
                <div className="moment-image">
                  <img
                    src={`/photos/studio/${moment.image}.jpg?v=20261217`}
                    alt={isId ? moment.altId : moment.altEn}
                    loading="lazy"
                  />
                  <span className="moment-arrow"><ArrowUpRight size={18} /></span>
                </div>
                <div className="moment-caption">
                  <div>
                    <span className="studio-kicker !text-[10px]">{isId ? moment.categoryId : moment.categoryEn}</span>
                    <h3>{isId ? moment.titleId : moment.titleEn}</h3>
                  </div>
                  <span className="moment-number font-mono font-bold">/{moment.number}</span>
                </div>
              </Link>
            ))}
          </div>
          <p className="sample-note">
            {isId
              ? 'Foto di atas sekadar inspirasi. Buka Galeri Acara untuk melihat dokumentasi acara PowerPlay 3.0.'
              : 'Sample inspiration. Open Event Gallery to explore photos from your actual event.'}
          </p>
        </section>

        {/* Cara Kerja 3 Langkah — Deep Forest-Teal Sunburst Band */}
        <section className="how-section">
          <div className="studio-container how-layout">
            <div className="how-intro" data-reveal>
              <span className="studio-kicker">
                <span className="pp-spark !w-3.5 !h-3.5" aria-hidden="true" />
                {isId ? 'SEMUDAH SATU, DUA, TIGA' : 'SIMPLE AS ONE, TWO, THREE'}
              </span>
              <h2>
                {isId ? 'Satu pose seru.' : 'A little pose.'}
                <br />
                {isId ? 'Kenangan ' : 'A lasting '}
                <em>{isId ? 'tak terlupa.' : 'memory.'}</em>
              </h2>
              <p>
                {isId ? 'Masuk ke bilik foto PowerPlay 3.0.' : 'Step into the PowerPlay 3.0 booth.'}
                <br />
                {isId ? 'Pilih bingkai favorit & simpan langsung di ponselmu.' : 'Pick your favorite frame and save right on your phone.'}
              </p>
              {user?.role === 'ADMIN' ? (
                <button type="button" className="pp-btn-sun" onClick={openBooth}>
                  <Camera size={17} />
                  <span>{isId ? 'Buka Bilik Foto' : 'Open photo booth'}</span>
                  <ArrowUpRight size={17} />
                </button>
              ) : (
                <Link href="/c" className="pp-btn-sun">
                  <QrCode size={17} />
                  <span>{isId ? 'Klaim Foto QR' : 'Claim QR Photos'}</span>
                  <ArrowUpRight size={17} />
                </Link>
              )}
            </div>

            <div className="how-steps">
              {[
                [
                  '01',
                  isId ? 'Rame-rame berpose.' : 'Bring your people.',
                  isId
                    ? 'Masuk bilik foto, cek pratinjau kamera (webcam atau DSLR Sony A6000), lalu pasang gaya terbaik.'
                    : 'Step into the booth, preview the camera feed, and strike your best poses.',
                ],
                [
                  '02',
                  isId ? 'Racik bingkai & warna.' : 'Customise frame & filter.',
                  isId
                    ? 'Pilih dari 30 koleksi bingkai PowerPlay 3.0, filter warna foto, gerak boomerang, serta tulis judul acara.'
                    : 'Choose from 30 PowerPlay 3.0 frames, photo filters, boomerang motion, and custom caption.',
                ],
                [
                  '03',
                  isId ? 'Pindai QR & bagikan Story.' : 'Scan QR & share your Story.',
                  isId
                    ? 'Pindai QR hasil akhir untuk mengunduh strip HD, video bergerak, dan template Instagram Story 9:16.'
                    : 'Scan the final QR to unlock HD photo strips, motion clips, and 9:16 IG Story posters.',
                ],
              ].map(([number, title, copy]) => (
                <div className="how-step" data-reveal key={number}>
                  <span>{number}</span>
                  <div>
                    <h3>{title}</h3>
                    <p>{copy}</p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>

        {/* Closing */}
        <section className="closing-section" data-reveal>
          <span className="studio-kicker">
            <span className="pp-spark !w-3.5 !h-3.5" aria-hidden="true" />
            {isId ? 'SATU IRAMA · SATU SUARA · SATU WARNA' : 'ONE RHYTHM · ONE VOICE · ONE COLOR'}
          </span>
          <div>
            <h2>
              {isId ? 'Sampai ketemu' : 'See you in'}
              <br />
              <em>{isId ? 'di galeri foto!' : 'the pictures.'}</em>
            </h2>
            <Link href="/events" className="closing-link" aria-label={t('Open your gallery')}>
              <ArrowUpRight />
            </Link>
          </div>
        </section>
      </main>

      <UserAuthModal
        isOpen={isAuthOpen}
        onClose={() => {
          setIsAuthOpen(false);
          pendingBooth.current = false;
        }}
        currentUser={user}
        onUserSelected={(selected) => {
          setUser(selected);
          localStorage.setItem('event_user', JSON.stringify(selected));
          if (pendingBooth.current) {
            setIsEntryModalOpen(true);
            pendingBooth.current = false;
          }
        }}
      />

      <BoothEntryModal
        isOpen={isEntryModalOpen}
        onClose={() => setIsEntryModalOpen(false)}
        onStartSession={handleStartSession}
        eventTitle="PowerPlay 3.0 Photobooth"
        eventLocation="Teknik Elektro UNS"
        eventDate="2026"
        initialMode={boothMode}
      />

      <CamBoothModal
        isOpen={isBoothOpen}
        onClose={() => setIsBoothOpen(false)}
        user={user}
        mode={boothMode}
        onSuccess={() => {
          if (user) {
            const updated = { ...user, hasScannedFace: true };
            setUser(updated);
            localStorage.setItem('event_user', JSON.stringify(updated));
          }
        }}
      />
    </div>
  );
}
