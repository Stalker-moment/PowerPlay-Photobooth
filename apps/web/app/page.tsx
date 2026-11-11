'use client';

import { useLanguage } from '../components/LanguageProvider';

import { useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, ArrowUpRight, Camera, ScanFace, Images, Check, Pause, Play } from 'lucide-react';
import Navbar from '../components/Navbar';
import UserAuthModal from '../components/UserAuthModal';
import CamBoothModal from '../components/CamBoothModal';
import BoothEntryModal from '../components/BoothEntryModal';
import { User } from '../lib/api';
import { useStudioMotion } from '../components/useStudioMotion';

const moments = [
  { image: 'night', title: 'One more song.', category: 'On the dance floor', number: '01', alt: 'An outdoor concert filled with people and warm stage lights' },
  { image: 'friends', title: 'Your kind of people.', category: 'Between the big moments', number: '02', alt: 'Friends sharing a meal and conversation around a table' },
  { image: 'gathering', title: 'A night to keep.', category: 'All together', number: '03', alt: 'An evening gathering under a canopy of lights' },
];

export default function HomePage() {
  const router = useRouter();
  const { t, language } = useLanguage();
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
    } catch { localStorage.removeItem('event_user'); }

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

  return (
    <div ref={rootRef} className={`powerplay-event studio-home${motionPaused ? ' motion-paused' : ''}`}>
      <Navbar user={user} onOpenAuth={() => setIsAuthOpen(true)} onOpenSelfie={openBooth} />
      <main>
        <button className="motion-toggle" onClick={() => setMotionPaused(!motionPaused)} aria-pressed={motionPaused} aria-label={motionPaused ? t("Resume animations") : t("Pause animations")}>{motionPaused ? <Play size={13} /> : <Pause size={13} />}<span>{motionPaused ? t("Resume motion") : t("Pause motion")}</span></button>
        <section className="studio-hero studio-container">
          <div className="hero-heading">
            <div className="hero-copy">
              <span className="studio-kicker">POWERPLAY 3.0 · BY CAM.</span>
              <h1><span className="hero-line">{language === 'id' ? 'Gaya lo.' : 'Your style.'}</span><span className="hero-line">{language === 'id' ? 'Cerita kita.' : 'Our stories.'}</span><span className="hero-line hero-line-accent">Powerplay 3.0</span></h1>
              <p className="hero-description">{language === 'id' ? 'Rame-rame bergaya, bawa pulang ceritanya. Jepret di photobooth, pindai QR, dan temukan momen lo dari tim media acara.' : 'Strike a pose together and take the memories home. Step into the booth, scan your QR, and find your moments from the event media team.'}</p>
              <div className="hero-buttons"><button onClick={openBooth} className="studio-button">{t("Open photo booth")}{" "}<ArrowUpRight size={17} /></button><Link className="studio-button studio-button-outline" href="/events">{t("Explore gallery")}{" "}<ArrowRight size={17} /></Link></div>
              <ul className="hero-checks"><li><Check size={14} /> {" "}{t("Make your own photo strip")}</li><li><Check size={14} /> {" "}{t("Find photos with a selfie")}</li><li><Check size={14} /> {" "}{t("Keep the good moments")}</li></ul>
            </div>
            <div className="hero-booth-visual" data-motion-visual>
              <span className="pp-sticker" aria-hidden="true">JEPRET! ✦</span>
              <img src="/photos/studio/booth-reference.webp" alt={t("Korean-style photo booth surrounded by playful portrait photo strips")} fetchPriority="high" />
              <span className="booth-visual-note">POWERPLAY 3.0 / PHOTO CLUB</span>
            </div>
          </div>
        </section>

        <section className="pp-platforms studio-container" aria-label="Powerplay platforms">
          <Link href="/photobooth"><span>01 / PHOTOBOOTH</span><h2>{language === 'id' ? 'Siap, gaya, jepret!' : 'Ready, pose, snap!'}</h2><p>{language === 'id' ? 'Gunakan webcam di browser. Buka hasil sesi lewat QR di ponsel setelah isi data diri.' : 'Use a webcam in your browser. Open your photos via QR after completing your details.'}</p><strong>{language === 'id' ? 'Buka booth' : 'Open booth'} ↗</strong></Link>
          <Link href="/events"><span>02 / GALERI ACARA</span><h2>{language === 'id' ? 'Cari momen lo.' : 'Find your moment.'}</h2><p>{language === 'id' ? 'Dokumentasi tim media, terpisah dari sesi booth. Buka tautan acara yang dibagikan panitia.' : 'Media team photos, separate from booth sessions. Open the event link shared by the organizer.'}</p><strong>{language === 'id' ? 'Lihat acara' : 'Explore events'} ↗</strong></Link>
          <Link href="/organizer"><span>03 / PANITIA</span><h2>{language === 'id' ? 'Di balik keseruan.' : 'Behind the scenes.'}</h2><p>{language === 'id' ? 'Kelola acara dan unggah dokumentasi. Pengaturan perangkat booth tersedia bagi operator yang berwenang.' : 'Manage events and upload photos. Authorized operators can configure booth hardware.'}</p><strong>{language === 'id' ? 'Studio panitia' : 'Organizer studio'} ↗</strong></Link>
        </section>
        <section id="moments" className="moments-section studio-container">
          <div className="section-heading" data-reveal><div><span className="studio-kicker">{t("THE EVENT EDIT")}</span><h2>{t("Good moments,")}{" "}<em>{t("great company.")}</em></h2></div><Link href="/events" className="studio-text-link">{t("View event gallery")}{" "}<ArrowUpRight size={18} /></Link></div>
          <div className="moment-grid">{moments.map((moment) => <Link key={moment.number} href="/events" className={`moment-item moment-${moment.number}`} data-reveal><div className="moment-image"><img src={`/photos/studio/${moment.image}.jpg`} alt={t(moment.alt)} loading="lazy" /><span className="moment-arrow"><ArrowUpRight size={20} /></span></div><div className="moment-caption"><div><span className="studio-kicker">{t(moment.category)}</span><h3>{t(moment.title)}</h3></div><span className="moment-number">/{moment.number}</span></div></Link>)}</div>
          <p className="sample-note">{t("A little inspiration. Open the gallery for photos from your event.")}</p>
        </section>

        <section className="how-section">
          <div className="studio-container how-layout"><div className="how-intro" data-reveal><span className="studio-kicker">{t("SIMPLE AS ONE, TWO, THREE")}</span><h2>{t("A little pose.")}<br />{t("A lasting")}{" "}<em>{t("memory.")}</em></h2><p>{t("One photo to get started.")}<br />{t("A whole event of memories to come back to.")}</p><button className="studio-button" onClick={openBooth}><Camera size={17} /> {" "}{t("Let’s take a photo")}{" "}<ArrowUpRight size={17} /></button></div><div className="how-steps">{[
            ['01', t("Bring your people."), t("Step into the photo booth. Pick a frame, get close, and make it your own.")],
            ['02', t("Make a little memory."), t("Take your photo strip and connect your face to your participant profile.")],
            ['03', t("Find your favourite moments."), t("Visit your personal gallery to discover the event photos and videos you appear in.")],
          ].map(([number, title, copy]) => <div className="how-step" data-reveal key={number}><span>{number}</span><div><h3>{t(title)}</h3><p>{t(copy)}</p></div></div>)}</div></div>
        </section>
        <section className="closing-section studio-container" data-reveal><span className="studio-kicker">{t("SOME NIGHTS DESERVE A SECOND LOOK.")}</span><div><h2>{t("See you in")}<br /><em>{t("the pictures.")}</em></h2><Link href="/events" className="closing-link" aria-label={t("Open your gallery")}><ArrowUpRight /></Link></div></section>
      </main>

      <UserAuthModal
        isOpen={isAuthOpen}
        onClose={() => { setIsAuthOpen(false); pendingBooth.current = false; }}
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
        eventTitle="CAM. Event Photobooth"
        eventLocation="Main Hall"
        eventDate="Live Event 2026"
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
