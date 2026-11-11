'use client';
import { useLanguage } from '../../../components/LanguageProvider';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import {
  MapPin,
  Camera,
  Printer,
  Sparkles,
  Cpu,
  Layers,
  ArrowUpRight,
  Clock,
  Radio,
  CheckCircle,
  HelpCircle,
  QrCode,
  Laptop,
} from 'lucide-react';
import Navbar from '../../../components/Navbar';
import UserAuthModal from '../../../components/UserAuthModal';
import CamBoothModal from '../../../components/CamBoothModal';
import {
  getOfflineKiosks,
  getAuthUser,
  OfflineKioskItem,
  User,
} from '../../../lib/api';

export default function OfflinePhotoboothPage() {
  const {t,language} = useLanguage();
  const [kiosks, setKiosks] = useState<OfflineKioskItem[]>([]);
  const [activeCount, setActiveCount] = useState(0);
  const [comingSoonCount, setComingSoonCount] = useState(0);
  const [loading, setLoading] = useState(true);

  // User auth state
  const [user, setUser] = useState<User | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showSelfieModal, setShowSelfieModal] = useState(false);

  useEffect(() => {
    setUser(getAuthUser());
    const onAuthChange = (e: any) => setUser(e.detail);
    window.addEventListener('auth-changed', onAuthChange);
    return () => window.removeEventListener('auth-changed', onAuthChange);
  }, []);

  useEffect(() => {
    setLoading(true);
    getOfflineKiosks()
      .then((data) => {
        setKiosks(data.items || []);
        setActiveCount(data.activeCount || 0);
        setComingSoonCount(data.comingSoonCount || 0);
      })
      .catch((err) => console.error('Failed to load offline kiosks:', err))
      .finally(() => setLoading(false));
  }, []);

  const handleOpenBooth = () => {
    if (user) {
      setShowSelfieModal(true);
    } else {
      setShowAuthModal(true);
    }
  };

  return (
    <main className="cam-page cam-existing-page min-h-screen bg-[#F3F7FC] text-[#223751] font-sans pb-28">
      <Navbar user={user} onOpenAuth={() => setShowAuthModal(true)} onOpenSelfie={handleOpenBooth} />

      {/* Hero Section */}
      <section className="border-b border-[#223751]/10 bg-white/70">
        <div className="max-w-7xl mx-auto px-6 py-14">
          <div className="max-w-3xl">
            <div className="flex items-center gap-2 mb-3">
              <span className="px-2.5 py-0.5 bg-[#5076AE]/10 text-[#5076AE] rounded text-[11px] font-mono uppercase tracking-wider flex items-center gap-1.5">
                <Radio size={13} className="text-emerald-500 animate-pulse" />
                <span>{t("From screen to keepsake")}</span>
              </span>
            </div>

            <h1 className="text-4xl md:text-5xl font-serif font-light text-[#223751] mb-4">
              {t("A little studio, wherever you are.")}</h1>
            <p className="text-sm md:text-base text-gray-600 font-sans leading-relaxed mb-6">
              {t("Make a photo strip in your browser, or explore")}<strong>{t("Physical booths")}</strong> {t("at selected venues for studio lighting and printed keepsakes.")}</p>

            {/* Quick dual switcher cards */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 mt-8">
              <div className="p-5 rounded-xl border border-[#223751]/15 bg-white shadow-sm flex flex-col justify-between">
                <div>
                  <div className="w-9 h-9 rounded-lg bg-[#5076AE]/10 text-[#5076AE] flex items-center justify-center mb-3">
                    <Laptop size={18} />
                  </div>
                  <h3 className="font-serif font-medium text-base mb-1">{t("Online photo studio")}</h3>
                  <p className="text-xs text-gray-500 font-sans mb-4">
                    {t("Take a little moment for yourself. No app to install.")}</p>
                </div>
                <button
                  onClick={handleOpenBooth}
                  className="w-full py-2 bg-[#223751] hover:bg-[#5076AE] text-white rounded text-xs font-mono uppercase tracking-wider transition-colors"
                >
                  {t("Open the online studio")}</button>
              </div>

              <div className="p-5 rounded-xl border border-emerald-200 bg-emerald-50/50 shadow-sm flex flex-col justify-between">
                <div>
                  <div className="w-9 h-9 rounded-lg bg-emerald-100 text-emerald-800 flex items-center justify-center mb-3">
                    <Printer size={18} />
                  </div>
                  <h3 className="font-serif font-medium text-base mb-1">{t("Physical photo booths")}</h3>
                  <p className="text-xs text-gray-600 font-sans mb-4">
                    {t("Studio cameras, considered lighting, and a keepsake you can hold.")}</p>
                </div>
                <a
                  href="#kiosk-directory"
                  className="w-full py-2 bg-emerald-700 hover:bg-emerald-800 text-white rounded text-xs font-mono uppercase tracking-wider transition-colors text-center"
                >
                  {t("See locations (")}{activeCount} {t("active)")}</a>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Kiosk Directory */}
      <section id="kiosk-directory" className="max-w-7xl mx-auto px-6 mt-12">
        <div className="flex items-center justify-between mb-8">
          <div>
            <h2 className="text-2xl font-serif font-light text-[#223751]">
              {t("Find your nearest booth")}</h2>
            <p className="text-xs font-mono text-gray-500 mt-1">
              {activeCount} {" "}{t("active locations ·")}{" "}{comingSoonCount} {t("coming soon")}</p>
          </div>
        </div>

        {loading ? (
          <div className="text-center py-20">
            <div className="w-10 h-10 border-4 border-[#5076AE] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
            <p className="text-xs font-mono uppercase tracking-wider text-gray-500">{t("Loading locations…")}</p>
          </div>
        ) : (
          <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
            {kiosks.map((k) => (
              <div
                key={k.id}
                className={`bg-white rounded-xl border p-6 shadow-sm transition-all flex flex-col justify-between ${
                  k.status === 'ACTIVE'
                    ? 'border-emerald-300 ring-1 ring-emerald-100'
                    : 'border-gray-200 opacity-90'
                }`}
              >
                <div>
                  <div className="flex items-start justify-between gap-4 mb-3">
                    <div>
                      <span className="text-[10px] font-mono uppercase tracking-widest text-gray-400 block mb-1">
                        {k.city}
                      </span>
                      <h3 className="text-lg font-serif font-medium text-[#223751]">
                        {k.name}
                      </h3>
                    </div>
                    {k.status === 'ACTIVE' ? (
                      <span className="px-2.5 py-1 bg-emerald-100 text-emerald-800 rounded-full text-[10px] font-mono uppercase tracking-wider flex items-center gap-1 shrink-0">
                        <CheckCircle size={11} /> {t("Open")}</span>
                    ) : (
                      <span className="px-2.5 py-1 bg-amber-100 text-amber-800 rounded-full text-[10px] font-mono uppercase tracking-wider shrink-0">
                        {t("Coming soon")}</span>
                    )}
                  </div>

                  <p className="text-xs text-gray-600 font-sans mb-4 flex items-start gap-1.5">
                    <MapPin size={14} className="text-[#5076AE] shrink-0 mt-0.5" />
                    <span>{k.address}</span>
                  </p>

                  {k.description && (
                    <p className="text-xs text-gray-500 font-sans leading-relaxed mb-4 border-t border-gray-100 pt-3">
                      {k.description}
                    </p>
                  )}
                </div>

                <div className="pt-4 border-t border-gray-100 flex items-center justify-between text-xs font-mono text-gray-500">
                  <span className="flex items-center gap-1.5">
                    <Clock size={13} className="text-[#5076AE]" />
                    <span>10:00 - 22:00 WIB</span>
                  </span>
                  <span className="text-[#5076AE] text-[11px]">
                    {t("Printed strips · Digital memories")}</span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Offline Kiosk Software & Hardware Architecture Plan */}
      <section className="max-w-7xl mx-auto px-6 mt-16">
        <details className="kiosk-roadmap bg-[#223751] text-white rounded-2xl p-8 md:p-12 shadow-xl"><summary>{t("What is next for CAM. booths?")}</summary>
          <div className="max-w-3xl">
            <div className="inline-flex items-center gap-2 px-3 py-1 bg-white/10 rounded-full text-xs font-mono text-white/80 mb-4">
              <Cpu size={14} />
              <span>Arsitektur Integrasi Software Kios Offline (Roadmap)</span>
            </div>
            <h2 className="text-2xl md:text-3xl font-serif font-light mb-4">
              Bagaimana Software Kios Offline Terhubung ke Website
            </h2>
            <p className="text-sm text-gray-300 font-sans leading-relaxed mb-8">
              Untuk mengotomatisasi photobooth fisik di venue acara dan mall, CAM. mengembangkan software kiosk management yang berjalan di layar sentuh kios dan terhubung secara real-time ke web platform ini.
            </p>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 font-mono text-xs">
            <div className="p-5 rounded-xl bg-white/5 border border-white/10">
              <div className="w-8 h-8 rounded bg-[#5076AE] text-white flex items-center justify-center mb-3">
                1
              </div>
              <h4 className="font-semibold text-white mb-2">Hardware & Touch UI</h4>
              <p className="text-gray-400 font-sans leading-relaxed text-[13px]">
                Aplikasi layar sentuh (Electron / Web Kiosk Mode) mengontrol kamera DSLR dan lampu studio, memandu pengunjung melakukan 4 pose dengan countdown suara.
              </p>
            </div>

            <div className="p-5 rounded-xl bg-white/5 border border-white/10">
              <div className="w-8 h-8 rounded bg-[#5076AE] text-white flex items-center justify-center mb-3">
                2
              </div>
              <h4 className="font-semibold text-white mb-2">Cetak Fisik + Dynamic QR</h4>
              <p className="text-gray-400 font-sans leading-relaxed text-[13px]">
                Printer thermal/sublimation langsung mencetak strip fisik 4-cut. Di bagian bawah strip tertera QR Code unik yang terhubung ke cloud CAM.
              </p>
            </div>

            <div className="p-5 rounded-xl bg-white/5 border border-white/10">
              <div className="w-8 h-8 rounded bg-[#5076AE] text-white flex items-center justify-center mb-3">
                3
              </div>
              <h4 className="font-semibold text-white mb-2">Cloud Face Matching</h4>
              <p className="text-gray-400 font-sans leading-relaxed text-[13px]">
                Foto otomatis diunggah ke API acara. Ketika tamu memindai QR code, wajah mereka langsung tertaut dan semua foto mereka di acara tersebut langsung terbuka!
              </p>
            </div>
          </div>
        </details>
      </section>

      {/* Auth Modal */}
      {showAuthModal && (
        <UserAuthModal
          isOpen={showAuthModal}
          onClose={() => setShowAuthModal(false)}
          currentUser={user}
          onUserSelected={(u) => {
            setUser(u);
            setShowAuthModal(false);
          }}
        />
      )}

      {/* Photobooth / Selfie Modal */}
      {showSelfieModal && user && (
        <CamBoothModal
          isOpen={showSelfieModal}
          onClose={() => setShowSelfieModal(false)}
          user={user}
          onSuccess={() => {
            const current = getAuthUser();
            if (current) setUser(current);
            setShowSelfieModal(false);
          }}
        />
      )}
    </main>
  );
}
