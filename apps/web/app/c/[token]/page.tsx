'use client';

import React, { useState, useEffect, use } from 'react';
import Link from 'next/link';
import {
  Download, Sparkles, CheckCircle2, ShieldCheck, User, Phone, Mail,
  Film, Image as ImageIcon, Camera, ArrowRight, ExternalLink, AlertCircle,
  FileArchive, RefreshCw, Check
} from 'lucide-react';
import confetti from 'canvas-confetti';
import {
  getBoothSession,
  unlockBoothSession,
  getBoothSessionDownloadAllUrl,
  BoothSessionDetail,
  BoothSessionLead,
} from '../../../lib/api';

export default function BoothClaimPortalPage({
  params,
}: {
  params: Promise<{ token: string }>;
}) {
  const resolvedParams = use(params);
  const token = resolvedParams.token;

  const [loading, setLoading] = useState(true);
  const [sessionDetail, setSessionDetail] = useState<BoothSessionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);

  // Form State
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [gender, setGender] = useState<'Laki-laki' | 'Perempuan'>('Laki-laki');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Fetch session details on mount
  useEffect(() => {
    let active = true;
    setLoading(true);
    setError(null);

    getBoothSession(token)
      .then((detail) => {
        if (active) {
          setSessionDetail(detail);
          setLoading(false);
        }
      })
      .catch((err) => {
        if (active) {
          setError(err.message || 'Gagal memuat sesi foto. Tautan mungkin salah atau kedaluwarsa.');
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [token]);

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    // Validation
    if (!name.trim() || name.trim().length < 2) {
      setFormError('Nama lengkap wajib diisi minimal 2 karakter.');
      return;
    }

    const cleanedPhone = phone.replace(/[\s-]/g, '');
    if (!/^(?:\+62|62|0)8[1-9][0-9]{7,11}$/.test(cleanedPhone) && !/^[0-9]{9,15}$/.test(cleanedPhone)) {
      setFormError('Nomor WhatsApp / HP tidak valid. Masukkan format yang benar (misal: 08123456789).');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError('Alamat email tidak valid.');
      return;
    }

    setSubmitting(true);
    try {
      const updated = await unlockBoothSession(token, {
        name: name.trim(),
        phone: cleanedPhone,
        email: email.trim().toLowerCase(),
        gender,
      });

      setSessionDetail(updated);

      try {
        if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) confetti({
          particleCount: 120,
          spread: 80,
          origin: { y: 0.6 },
          colors: ['#5076AE', '#DDE9F8', '#223751', '#F8E4EC'],
        });
      } catch {}
    } catch (err: any) {
      setFormError(err.message || 'Gagal membuka akses foto. Silakan coba kembali.');
    } finally {
      setSubmitting(false);
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#F3F7FC] flex flex-col items-center justify-center p-4">
        <div className="w-12 h-12 rounded-full border-3 border-[#5076AE] border-t-transparent animate-spin mb-4" />
        <h2 className="text-base font-bold text-[#223751]">Memuat galeri foto Anda…</h2>
        <p className="text-xs text-[#5076AE] mt-1">Menghubungkan ke sesi photobooth</p>
      </div>
    );
  }

  if (error || !sessionDetail) {
    return (
      <div className="min-h-screen bg-[#F3F7FC] flex flex-col items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-lg border border-red-200 p-6 text-center shadow-sm">
          <div className="w-12 h-12 rounded-full bg-red-50 text-red-600 flex items-center justify-center mx-auto mb-3">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-bold text-[#223751]">Tautan Tidak Dapat Dibuka</h2>
          <p className="text-xs text-gray-600 mt-2 leading-relaxed">
            {error || 'Sesi foto tidak ditemukan atau sudah melewati batas waktu retensi penyimpanan.'}
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center justify-center px-4 py-2 rounded bg-[#223751] text-white text-xs font-bold hover:bg-[#1a2b40] transition-colors"
          >
            Kembali ke Beranda
          </Link>
        </div>
      </div>
    );
  }

  const { event, isUnlocked, lead, files, downloadAllUrl } = sessionDetail;

  return (
    <div className="min-h-screen bg-[#F3F7FC] text-[#223751] flex flex-col">
      {/* Header Bar */}
      <header className="bg-white border-b border-[#223751]/10 sticky top-0 z-30 shadow-2xs">
        <div className="max-w-5xl mx-auto px-4 py-3 flex items-center justify-between">
          <Link href="/" className="flex items-center gap-2 group">
            <span className="w-7 h-7 rounded bg-[#223751] text-white font-mono text-xs font-black flex items-center justify-center tracking-tighter">
              CAM.
            </span>
            <span className="text-xs font-bold text-[#223751] tracking-tight uppercase">
              Event Photobooth
            </span>
          </Link>

          {event && (
            <Link
              href={`/events/${event.slug}`}
              className="text-xs font-medium text-[#5076AE] hover:text-[#223751] flex items-center gap-1 transition-colors"
              title="Lihat seluruh galeri acara"
            >
              <span className="truncate max-w-[150px] sm:max-w-xs">{event.title}</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </Link>
          )}
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-4xl w-full mx-auto p-4 sm:p-6 md:p-8">
        {/* Event Banner Card */}
        <div className="bg-white rounded-lg border border-[#223751]/10 p-5 sm:p-6 shadow-sm mb-6 flex flex-col sm:flex-row items-center gap-5">
          {event?.coverUrl ? (
            <img
              src={event.coverUrl}
              alt={event.title}
              className="w-20 h-20 sm:w-24 sm:h-24 rounded-md object-cover border border-[#223751]/10 shrink-0"
            />
          ) : (
            <div className="w-20 h-20 sm:w-24 sm:h-24 rounded-md bg-[#DDE9F8] text-[#5076AE] flex items-center justify-center font-bold text-2xl shrink-0">
              📸
            </div>
          )}

          <div className="flex-1 text-center sm:text-left">
            <span className="inline-block px-2 py-0.5 rounded text-[10px] font-mono font-bold bg-[#DDE9F8] text-[#223751] uppercase tracking-wider mb-1">
              Event Memory Vault
            </span>
            <h1 className="text-xl sm:text-2xl font-black text-[#223751] tracking-tight">
              {event?.title || 'Event Photo Session'}
            </h1>
            <p className="text-xs text-gray-500 mt-1">
              {event?.date ? new Date(event.date).toLocaleDateString('id-ID', { day: 'numeric', month: 'long', year: 'numeric' }) : ''}
              {event?.location ? ` · ${event.location}` : ''}
            </p>
          </div>
        </div>

        {/* ======================================================== */}
        {/* DIRECT PHOTO ACCESS & SHOWCASE                           */}
        {/* ======================================================== */}
        <div className="space-y-8 animate-in fade-in duration-200">
          {/* Welcome & Download ZIP Banner */}
          <div className="bg-gradient-to-r from-[#223751] to-[#345175] text-white rounded-lg p-5 sm:p-6 shadow-sm flex flex-col md:flex-row items-center justify-between gap-5">
            <div>
              <div className="inline-flex items-center gap-1.5 px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-300 border border-emerald-400/30 text-[10px] font-bold uppercase tracking-wider mb-2">
                <CheckCircle2 className="w-3.5 h-3.5" />
                <span>Foto Siap Diakses Langsung</span>
              </div>
              <h2 className="text-xl sm:text-2xl font-black tracking-tight">
                {isUnlocked && lead?.name ? `Halo, ${lead.name}! 🎉` : 'Foto Anda menunggu!'}
              </h2>
              <p className="text-xs text-gray-200 mt-1 max-w-lg leading-relaxed">
                Hasil jepretan photobooth Anda sudah siap. Anda dapat langsung mengunduh foto strip dan animasi di bawah, atau isi formulir untuk mengunduh seluruh arsip ZIP.
              </p>
            </div>

            {isUnlocked && downloadAllUrl ? (
              <a
                href={downloadAllUrl}
                download
                className="w-full md:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-md bg-white hover:bg-gray-100 text-[#223751] text-xs font-bold uppercase tracking-wider shadow-md transition-transform hover:scale-102 shrink-0"
              >
                <FileArchive className="w-4 h-4 text-[#5076AE]" />
                <span>Unduh Semua (ZIP)</span>
              </a>
            ) : null}
          </div>

          {/* 1. Final Framed Strip Showcase */}
          {files?.stripUrl && (
            <section className="bg-white rounded-lg border border-[#223751]/10 p-5 sm:p-6 shadow-sm">
              <div className="flex items-center justify-between pb-3 border-b border-[#223751]/10 mb-5">
                <div>
                  <h3 className="text-base font-bold text-[#223751] flex items-center gap-2">
                    <ImageIcon className="w-4 h-4 text-[#5076AE]" />
                    <span>Strip Foto Jadi (Framed Print)</span>
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Hasil cetak digital beresolusi tinggi dengan bingkai resmi acara.
                  </p>
                </div>
                <a
                  href={files.stripUrl}
                  download="cam-photo-strip.png"
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded bg-[#223751] text-white hover:bg-[#1a2b40] text-xs font-bold transition-all shadow-xs"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>Simpan Foto</span>
                </a>
              </div>

              <div className="flex flex-col items-center">
                <div className="max-h-[70vh] rounded border border-gray-200 shadow-md overflow-hidden bg-gray-50 p-2">
                  <img
                    src={files.stripUrl}
                    alt="Framed Photo Strip"
                    className="max-h-[65vh] w-auto object-contain mx-auto rounded-xs"
                  />
                </div>
              </div>
            </section>
          )}

          {/* 2. Animated Live Frame Showcase (GIF / Video) */}
          {(files?.gifUrl || files?.webmUrl) && (
            <section className="bg-white rounded-lg border border-[#223751]/10 p-5 sm:p-6 shadow-sm">
              <div className="flex items-center justify-between pb-3 border-b border-[#223751]/10 mb-5">
                <div>
                  <h3 className="text-base font-bold text-[#223751] flex items-center gap-2">
                    <Film className="w-4 h-4 text-[#5076AE]" />
                    <span>Animasi Live Motion (Live Strip)</span>
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Seluruh slot foto bergerak serentak dalam klip live interaktif.
                  </p>
                </div>
                <div className="flex items-center gap-2">
                  {files.gifUrl && (
                    <a
                      href={files.gifUrl}
                      download="cam-animated-strip.gif"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded bg-[#5076AE] hover:bg-[#406296] text-white text-xs font-bold transition-colors shadow-2xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Unduh GIF</span>
                    </a>
                  )}
                  {files.webmUrl && (
                    <a
                      href={files.webmUrl}
                      download="cam-animated-strip.webm"
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded border border-gray-300 hover:border-gray-400 text-xs font-bold transition-colors"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>Unduh Video</span>
                    </a>
                  )}
                </div>
              </div>

              <div className="flex flex-col items-center">
                <div className="max-h-[70vh] rounded border border-gray-200 shadow-md overflow-hidden bg-gray-50 p-2">
                  {files.gifUrl ? (
                    <img
                      src={files.gifUrl}
                      alt="Animated Live Strip"
                      className="max-h-[65vh] w-auto object-contain mx-auto rounded-xs"
                    />
                  ) : files.webmUrl ? (
                    <video
                      src={files.webmUrl}
                      autoPlay
                      loop
                      muted
                      playsInline
                      className="max-h-[65vh] w-auto object-contain mx-auto rounded-xs"
                    />
                  ) : null}
                </div>
              </div>
            </section>
          )}

          {/* 3. Lead Form Card for ZIP Archive & WhatsApp Send */}
          {!isUnlocked && (
            <div className="bg-white rounded-lg border border-[#223751]/10 p-6 sm:p-8 shadow-sm">
              <div className="text-center pb-5 border-b border-[#223751]/10 mb-6">
                <div className="w-12 h-12 rounded-full bg-[#DDE9F8] text-[#223751] flex items-center justify-center mx-auto mb-3 shadow-2xs">
                  <FileArchive className="w-6 h-6 text-[#5076AE]" />
                </div>
                <h3 className="text-lg font-bold text-[#223751]">
                  Buka foto Powerplay Anda
                </h3>
                <p className="text-xs text-gray-600 mt-1 max-w-md mx-auto leading-relaxed">
                  Isi data diri untuk membuka foto dan mencatat pengambilan kepada panitia. Data ini bukan verifikasi identitas.
                </p>
              </div>

              {formError && (
                <div className="mb-5 p-3 rounded bg-red-50 border border-red-200 text-red-600 text-xs flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              <form onSubmit={handleUnlockSubmit} className="space-y-4 max-w-lg mx-auto">
                <div>
                  <label className="block text-xs font-bold text-[#223751] mb-1">
                    Nama Lengkap <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <User className="w-4 h-4 text-gray-400 absolute left-3 top-3 pointer-events-none" />
                    <input
                      type="text"
                      required
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Contoh: Rian Pratama"
                      className="w-full pl-9 pr-3 py-2.5 rounded border border-gray-300 text-xs text-[#223751] placeholder-gray-400 focus:outline-none focus:border-[#5076AE] focus:ring-1 focus:ring-[#5076AE] transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#223751] mb-1">
                    Nomor WhatsApp / HP <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Phone className="w-4 h-4 text-gray-400 absolute left-3 top-3 pointer-events-none" />
                    <input
                      type="tel"
                      required
                      value={phone}
                      onChange={(e) => setPhone(e.target.value)}
                      placeholder="081234567890"
                      className="w-full pl-9 pr-3 py-2.5 rounded border border-gray-300 text-xs text-[#223751] placeholder-gray-400 focus:outline-none focus:border-[#5076AE] focus:ring-1 focus:ring-[#5076AE] transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#223751] mb-1">
                    Alamat Email <span className="text-red-500">*</span>
                  </label>
                  <div className="relative">
                    <Mail className="w-4 h-4 text-gray-400 absolute left-3 top-3 pointer-events-none" />
                    <input
                      type="email"
                      required
                      value={email}
                      onChange={(e) => setEmail(e.target.value)}
                      placeholder="nama@email.com"
                      className="w-full pl-9 pr-3 py-2.5 rounded border border-gray-300 text-xs text-[#223751] placeholder-gray-400 focus:outline-none focus:border-[#5076AE] focus:ring-1 focus:ring-[#5076AE] transition-all"
                    />
                  </div>
                </div>

                <div>
                  <label className="block text-xs font-bold text-[#223751] mb-1">
                    Jenis Kelamin <span className="text-red-500">*</span>
                  </label>
                  <div className="grid grid-cols-2 gap-3">
                    {(['Laki-laki', 'Perempuan'] as const).map((opt) => (
                      <button
                        key={opt}
                        type="button"
                        onClick={() => setGender(opt)}
                        className={`py-2 px-3 rounded border text-xs font-bold flex items-center justify-center gap-2 transition-all ${
                          gender === opt
                            ? 'bg-[#223751] text-white border-[#223751] shadow-xs'
                            : 'bg-white text-gray-700 border-gray-300 hover:border-gray-400'
                        }`}
                      >
                        <span>{opt}</span>
                        {gender === opt && <Check className="w-3.5 h-3.5" />}
                      </button>
                    ))}
                  </div>
                </div>

                <div className="pt-2">
                  <button
                    type="submit"
                    disabled={submitting}
                    className="w-full py-3 px-4 rounded bg-[#5076AE] hover:bg-[#406296] text-white text-xs font-bold uppercase tracking-wider shadow-sm transition-all flex items-center justify-center gap-2 disabled:opacity-50"
                  >
                    {submitting ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>Menyimpan data…</span>
                      </>
                    ) : (
                      <>
                        <span>Buka Unduhan ZIP & Rekap</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              </form>
            </div>
          )}

          {/* 3. Individual Raw Photos Grid */}
            {files?.rawStills && files.rawStills.length > 0 && (
              <section className="bg-white rounded-lg border border-[#223751]/10 p-6 shadow-sm">
                <div className="pb-3 border-b border-[#223751]/10 mb-4">
                  <h3 className="text-base font-bold text-[#223751] flex items-center gap-2">
                    <Camera className="w-4 h-4 text-[#5076AE]" />
                    <span>Foto Raw Satuan ({files.rawStills.length} Foto)</span>
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Foto asli per jepretan sebelum dipasang ke bingkai.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                  {files.rawStills.map((src, idx) => (
                    <div
                      key={idx}
                      className="group relative rounded border border-gray-200 overflow-hidden bg-gray-100 flex flex-col justify-between shadow-2xs hover:shadow-sm transition-shadow"
                    >
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-black/5">
                        <img
                          src={src}
                          alt={`Raw Photo ${idx + 1}`}
                          className="w-full h-full object-cover transition-transform group-hover:scale-105 duration-200"
                        />
                        <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/70 text-white text-[9px] font-mono font-bold">
                          Foto #{idx + 1}
                        </span>
                      </div>
                      <div className="p-2 bg-white flex items-center justify-between">
                        <span className="text-[11px] font-mono font-bold text-gray-600">
                          Take {idx + 1}
                        </span>
                        <a
                          href={src}
                          download={`raw-photo-${idx + 1}.jpg`}
                          className="p-1 rounded hover:bg-gray-100 text-[#5076AE] hover:text-[#223751] transition-colors"
                          title="Unduh foto ini"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* 4. Individual Live Video Clips Grid */}
            {files?.rawVideos && files.rawVideos.length > 0 && (
              <section className="bg-white rounded-lg border border-[#223751]/10 p-6 shadow-sm">
                <div className="pb-3 border-b border-[#223751]/10 mb-4">
                  <h3 className="text-base font-bold text-[#223751] flex items-center gap-2">
                    <Film className="w-4 h-4 text-[#5076AE]" />
                    <span>Live Video Clips ({files.rawVideos.length} Klip)</span>
                  </h3>
                  <p className="text-xs text-gray-500 mt-0.5">
                    Klip video 1.5 detik per jepretan foto.
                  </p>
                </div>

                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                  {files.rawVideos.map((videoSrc, idx) => (
                    <div
                      key={idx}
                      className="group relative rounded border border-gray-200 overflow-hidden bg-gray-100 flex flex-col justify-between shadow-2xs hover:shadow-sm transition-shadow"
                    >
                      <div className="relative aspect-[4/3] w-full overflow-hidden bg-black/5">
                        <video
                          src={videoSrc}
                          autoPlay
                          loop
                          muted
                          playsInline
                          className="w-full h-full object-cover"
                        />
                        <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded bg-black/70 text-white text-[9px] font-mono font-bold">
                          Klip #{idx + 1}
                        </span>
                      </div>
                      <div className="p-2 bg-white flex items-center justify-between">
                        <span className="text-[11px] font-mono font-bold text-gray-600">
                          Live {idx + 1}
                        </span>
                        <a
                          href={videoSrc}
                          download={`raw-video-${idx + 1}.webm`}
                          className="p-1 rounded hover:bg-gray-100 text-[#5076AE] hover:text-[#223751] transition-colors"
                          title="Unduh klip video ini"
                        >
                          <Download className="w-3.5 h-3.5" />
                        </a>
                      </div>
                    </div>
                  ))}
                </div>
              </section>
            )}

            {/* AI Face Search Invitation */}
            {event && (
              <div className="bg-[#DDE9F8]/50 border border-[#A7BEDC]/60 rounded-lg p-5 flex flex-col sm:flex-row items-center justify-between gap-4">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-full bg-[#5076AE] text-white flex items-center justify-center shrink-0">
                    <Sparkles className="w-5 h-5" />
                  </div>
                  <div>
                    <h4 className="text-xs font-bold text-[#223751]">
                      Ingin mencari foto Anda lainnya di seluruh event ini?
                    </h4>
                    <p className="text-[11px] text-gray-600 mt-0.5">
                      Gunakan fitur pencarian wajah cerdas dengan swafoto untuk menemukan semua momen Anda.
                    </p>
                  </div>
                </div>

                <Link
                  href={`/events/${event.slug}`}
                  className="w-full sm:w-auto px-4 py-2 rounded bg-[#223751] hover:bg-[#1a2b40] text-white text-xs font-bold transition-colors flex items-center justify-center gap-1.5 shrink-0"
                >
                  <span>Buka Galeri Acara</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </Link>
              </div>
            )}
          </div>
      </main>

      {/* Footer */}
      <footer className="mt-auto py-5 border-t border-[#223751]/10 bg-white text-center text-xs text-gray-500">
        <p className="font-mono text-[11px]">
          CAM. · Intelligent Event Gallery & Commercial Photobooth Platform
        </p>
      </footer>
    </div>
  );
}

