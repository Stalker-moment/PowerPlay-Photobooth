'use client';

import React, { useState, useEffect, Suspense } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Download, Sparkles, CheckCircle2, ShieldCheck, User, Phone, Mail,
  Film, Image as ImageIcon, Camera, ArrowRight, ExternalLink, AlertCircle,
  FileArchive, RefreshCw, Check, Share2, Smartphone, Volume2, VolumeX
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { useLanguage } from '../../../components/LanguageProvider';
import LanguageSwitcher from '../../../components/LanguageSwitcher';
import { resolveFilterCss } from '../../../lib/photobooth/designs';
import {
  getBoothSession,
  unlockBoothSession,
  getBoothSessionDownloadAllUrl,
  BoothSessionDetail,
  BoothSessionLead,
} from '../../../lib/api';

function getDownloadUrl(url?: string | null): string {
  if (!url) return '#';
  if (url.startsWith('data:')) return url;
  return url.includes('?') ? `${url}&download=1` : `${url}?download=1`;
}

async function generateStoryPoster(stripUrl: string, eventTitle?: string, dateStr?: string): Promise<string> {
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const canvas = document.createElement('canvas');
        canvas.width = 1080;
        canvas.height = 1920;
        const ctx = canvas.getContext('2d');
        if (!ctx) return resolve(stripUrl);

        // 1. Background gradient matching PowerPlay Navy and Soft Cream
        const grad = ctx.createLinearGradient(0, 0, 0, 1920);
        grad.addColorStop(0, '#111B27');
        grad.addColorStop(0.5, '#233958');
        grad.addColorStop(1, '#0e1824');
        ctx.fillStyle = grad;
        ctx.fillRect(0, 0, 1080, 1920);

        // Subtle decorative pattern grid
        ctx.strokeStyle = 'rgba(255, 207, 54, 0.08)';
        ctx.lineWidth = 1;
        for (let x = 40; x < 1080; x += 40) {
          ctx.beginPath();
          ctx.moveTo(x, 0);
          ctx.lineTo(x, 1920);
          ctx.stroke();
        }
        for (let y = 40; y < 1920; y += 40) {
          ctx.beginPath();
          ctx.moveTo(0, y);
          ctx.lineTo(1080, y);
          ctx.stroke();
        }

        // 2. Top Header Branding
        ctx.save();
        // CAM. pill
        ctx.fillStyle = '#FFCF36';
        ctx.beginPath();
        if (typeof (ctx as any).roundRect === 'function') {
          (ctx as any).roundRect(1080 / 2 - 90, 80, 180, 52, 26);
        } else {
          ctx.rect(1080 / 2 - 90, 80, 180, 52);
        }
        ctx.fill();
        ctx.fillStyle = '#233958';
        ctx.font = '900 24px monospace';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('CAM. PHOTO', 1080 / 2, 80 + 26);

        // Event Title
        ctx.fillStyle = '#FFFFFF';
        ctx.font = 'bold 36px sans-serif';
        ctx.fillText(eventTitle || 'POWERPLAY 3.0', 1080 / 2, 175);

        if (dateStr) {
          ctx.fillStyle = '#FFCF36';
          ctx.font = '500 22px sans-serif';
          ctx.fillText(dateStr, 1080 / 2, 220);
        }
        ctx.restore();

        // 3. Draw Centered Strip with Realistic Drop Shadow
        const stripAspect = img.naturalWidth / img.naturalHeight;
        const targetH = 1420;
        const targetW = targetH * stripAspect;
        const posX = (1080 - targetW) / 2;
        const posY = 265;

        ctx.save();
        ctx.shadowColor = 'rgba(0, 0, 0, 0.55)';
        ctx.shadowBlur = 45;
        ctx.shadowOffsetY = 25;
        ctx.drawImage(img, posX, posY, targetW, targetH);
        ctx.restore();

        // 4. Bottom Footer
        ctx.save();
        ctx.fillStyle = 'rgba(255, 255, 255, 0.6)';
        ctx.font = 'bold 20px monospace';
        ctx.textAlign = 'center';
        ctx.fillText('✦ CAPTURE AT MOMENT · INSTAGRAM STORY READY ✦', 1080 / 2, 1860);
        ctx.restore();

        resolve(canvas.toDataURL('image/jpeg', 0.96));
      } catch (err) {
        console.warn('Canvas story generation error fallback:', err);
        resolve(stripUrl);
      }
    };
    img.onerror = () => resolve(stripUrl);
    img.src = stripUrl;
  });
}

function ClaimPortalContent({ token }: { token: string }) {
  const { language } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [sessionDetail, setSessionDetail] = useState<BoothSessionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeMediaTab, setActiveMediaTab] = useState<'animated' | 'strip' | 'takes' | 'story'>('animated');
  const [animationFormat, setAnimationFormat] = useState<'video' | 'gif'>('video');
  const [filterMode, setFilterMode] = useState<'filtered' | 'original'>('filtered');
  const [storyImageUrl, setStoryImageUrl] = useState<string | null>(null);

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
    if (!token) {
      setError('Token klaim tidak ditemukan pada URL.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    getBoothSession(token)
      .then((detail) => {
        if (active) {
          setSessionDetail(detail);
          setLoading(false);
          if (detail?.files) {
            if (detail.files.webmUrl) {
              setAnimationFormat('video');
              setActiveMediaTab('animated');
            } else if (detail.files.gifUrl) {
              setAnimationFormat('gif');
              setActiveMediaTab('animated');
            } else if (detail.files.stripUrl) {
              setActiveMediaTab('strip');
            } else {
              setActiveMediaTab('takes');
            }
          }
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

  // Auto-poll when upload is pending in background from kiosk
  useEffect(() => {
    if (!token || !sessionDetail) return;
    const isPending =
      sessionDetail.uploadStatus === 'PENDING_MEDIA' ||
      (!sessionDetail.isMediaReady && !sessionDetail.files?.stripUrl);
    if (!isPending) return;

    const interval = setInterval(async () => {
      try {
        const latest = await getBoothSession(token);
        if (latest && (latest.uploadStatus === 'COMPLETED' || latest.isMediaReady || latest.files?.stripUrl)) {
          setSessionDetail(latest);
          if (latest.files) {
            if (latest.files.webmUrl) {
              setAnimationFormat('video');
              setActiveMediaTab('animated');
            } else if (latest.files.gifUrl) {
              setAnimationFormat('gif');
              setActiveMediaTab('animated');
            } else if (latest.files.stripUrl) {
              setActiveMediaTab('strip');
            } else {
              setActiveMediaTab('takes');
            }
          }
        }
      } catch (err) {
        // network glitch, ignore and retry next interval
      }
    }, 3000);

    return () => clearInterval(interval);
  }, [token, sessionDetail?.uploadStatus, sessionDetail?.isMediaReady, sessionDetail?.files?.stripUrl]);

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
          colors: ['#233958', '#FFCF36', '#E64B32', '#FFF5DC'],
        });
      } catch {}
    } catch (err: any) {
      setFormError(err.message || 'Gagal membuka akses foto. Silakan coba kembali.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePhoneChange = (val: string) => {
    let digits = val.replace(/\D/g, '');
    if (digits.startsWith('62')) {
      digits = '0' + digits.slice(2);
    }
    if (digits.length > 8) {
      digits = digits.replace(/(\d{4})(\d{4})(\d+)/, '$1-$2-$3');
    } else if (digits.length > 4) {
      digits = digits.replace(/(\d{4})(\d+)/, '$1-$2');
    }
    setPhone(digits);
  };

  const handleShareSession = async () => {
    const shareUrl = typeof window !== 'undefined' ? window.location.href : '';
    const shareText = language === 'id'
      ? `Lihat hasil jepretan photobooth seru saya di ${sessionDetail?.event?.title || 'PowerPlay 3.0'}!`
      : `Check out my awesome photobooth shots from ${sessionDetail?.event?.title || 'PowerPlay 3.0'}!`;

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: sessionDetail?.event?.title || 'PowerPlay Photobooth',
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {}
    }

    const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(`${shareText}\n${shareUrl}`)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  // Derived asset selections (safe optional chaining to guarantee hook order on all renders)
  const event = sessionDetail?.event;
  const isUnlocked = Boolean(sessionDetail?.isUnlocked);
  const lead = sessionDetail?.lead;
  const files = sessionDetail?.files;
  const downloadAllUrl = sessionDetail?.downloadAllUrl;
  const isPendingUpload =
    sessionDetail?.uploadStatus === 'PENDING_MEDIA' ||
    (!sessionDetail?.isMediaReady && !files?.stripUrl);

  const hasOriginal = Boolean(
    files?.originalStripUrl ||
    files?.originalWebmUrl ||
    files?.originalGifUrl ||
    (files?.rawStillsFiltered && files.rawStillsFiltered.length > 0)
  );

  const activeStripUrl = (filterMode === 'original' && files?.originalStripUrl) ? files.originalStripUrl : files?.stripUrl;
  const activeWebmUrl = (filterMode === 'original' && files?.originalWebmUrl) ? files.originalWebmUrl : files?.webmUrl;
  const activeGifUrl = (filterMode === 'original' && files?.originalGifUrl) ? files.originalGifUrl : files?.gifUrl;
  const activeRawStills = (filterMode === 'filtered' && files?.rawStillsFiltered && files.rawStillsFiltered.length > 0)
    ? files.rawStillsFiltered
    : (files?.rawStills || []);
  const activeRawVideos = (filterMode === 'filtered' && files?.rawVideosFiltered && files.rawVideosFiltered.length > 0)
    ? files.rawVideosFiltered
    : (files?.rawVideos || []);

  // Generate Story 9:16 poster lazily only when user accesses the Story tab
  // (Declared unconditionally before any return statements to satisfy React Rules of Hooks)
  useEffect(() => {
    if (activeMediaTab === 'story' && activeStripUrl) {
      const dateText = event?.date
        ? new Date(event.date).toLocaleDateString(language === 'id' ? 'id-ID' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
        : undefined;
      generateStoryPoster(activeStripUrl, event?.title, dateText)
        .then((url) => setStoryImageUrl(url))
        .catch((e) => console.warn('Could not generate story poster:', e));
    }
  }, [activeMediaTab, activeStripUrl, event?.title, event?.date, language]);

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FFF5DC] flex flex-col items-center justify-center p-4">
        <div className="w-12 h-12 rounded-full border-4 border-[#233958] border-t-transparent animate-spin mb-4" />
        <h2 className="text-base font-black text-[#233958]">Memuat galeri foto Anda…</h2>
        <p className="text-xs font-bold text-[#233958]/70 mt-1">Menghubungkan ke sesi photobooth</p>
      </div>
    );
  }

  if (error || !sessionDetail) {
    return (
      <div className="min-h-screen bg-[#FFF5DC] flex flex-col items-center justify-center p-4">
        <div className="max-w-md w-full bg-white rounded-2xl border-2 sm:border-3 border-[#233958] p-6 text-center shadow-[6px_6px_0_#233958]">
          <div className="w-12 h-12 rounded-full bg-red-100 border-2 border-red-500 text-red-600 flex items-center justify-center mx-auto mb-3">
            <AlertCircle className="w-6 h-6" />
          </div>
          <h2 className="text-lg font-black text-[#233958]">Tautan Tidak Dapat Dibuka</h2>
          <p className="text-xs font-bold text-gray-600 mt-2 leading-relaxed">
            {error || 'Sesi foto tidak ditemukan atau sudah melewati batas waktu retensi penyimpanan.'}
          </p>
          <Link
            href="/"
            className="mt-5 inline-flex items-center justify-center px-5 py-2.5 rounded-xl border-2 border-[#233958] bg-[#233958] text-white text-xs font-black uppercase tracking-wider hover:bg-[#1a2b40] shadow-[2px_2px_0_#233958] transition-all"
          >
            Kembali ke Beranda
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FFF5DC] text-[#233958] flex flex-col">
      {/* Powerplay Branded Header Bar */}
      <header className="h-14 shrink-0 px-4 sm:px-6 flex items-center justify-between border-b-2 border-[#233958] bg-[#FFCF36] shadow-xs sticky top-0 z-40">
        <div className="flex items-center gap-3">
          <Link href="/" className="flex items-center gap-2 group">
            <span className="w-8 h-8 rounded-lg bg-[#233958] text-[#FFCF36] font-mono text-sm font-black flex items-center justify-center tracking-tighter shadow-[1px_1px_0_#233958]">
              CAM.
            </span>
            <div>
              <h1 className="text-xs sm:text-sm font-black tracking-tight uppercase text-[#233958] leading-none">
                Powerplay 3.0 · Claim
              </h1>
              <span className="block text-[9px] sm:text-[10px] font-bold text-[#233958]/80 leading-tight mt-0.5">
                {language === 'id' ? 'Galeri Sesi Photobooth' : 'Photobooth Session Vault'}
              </span>
            </div>
          </Link>
        </div>

        <div className="flex items-center gap-3">
          <LanguageSwitcher />
          {event && (
            <Link
              href={`/events/${event.slug}`}
              className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg border-2 border-[#233958] bg-white text-[#233958] hover:bg-[#FFFDF7] text-xs font-bold transition-all shadow-[2px_2px_0_#233958]"
              title="Lihat seluruh galeri acara"
            >
              <span className="truncate max-w-[120px] sm:max-w-xs">{event.title}</span>
              <ExternalLink className="w-3.5 h-3.5 shrink-0" />
            </Link>
          )}
        </div>
      </header>

      {/* Main Content Container */}
      <main className="flex-1 max-w-4xl w-full mx-auto p-4 sm:p-6 md:p-8 space-y-6">
        {/* Master Photobooth Vault Ticket */}
        <section className="bg-white rounded-3xl border-2 sm:border-3 border-[#233958] shadow-[7px_7px_0_#233958] overflow-hidden">
          
          {/* Ticket Header Banner (Navy & Gold Studio Accent) */}
          <div className="bg-[#233958] text-white p-6 sm:p-7 border-b-2 border-[#233958] flex flex-col md:flex-row items-center justify-between gap-6">
            <div className="flex flex-col sm:flex-row items-center gap-4 text-center sm:text-left">
              {event?.coverUrl ? (
                <img
                  src={event.coverUrl}
                  alt={event.title}
                  className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl object-cover border-2 border-white/40 shadow-md shrink-0"
                />
              ) : (
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-xl bg-[#FFCF36] text-[#233958] border-2 border-[#233958] shadow-[3px_3px_0_#000] flex items-center justify-center font-black text-2xl shrink-0">
                  📸
                </div>
              )}

              <div>
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-1.5">
                  <span className="inline-block px-3 py-0.5 rounded-full text-[10px] font-mono font-black bg-[#FFCF36] text-[#233958] uppercase tracking-wider shadow-2xs">
                    EVENT PHOTOBOOTH VAULT
                  </span>
                  {isPendingUpload ? (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-amber-300 text-[#233958] text-[10px] font-mono font-black uppercase animate-pulse">
                      <RefreshCw className="w-3 h-3 animate-spin" />
                      <span>{language === 'id' ? 'Sinkronisasi Media Venue' : 'Syncing Venue Media'}</span>
                    </span>
                  ) : (
                    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-400 text-[#233958] text-[10px] font-mono font-black uppercase">
                      <CheckCircle2 className="w-3 h-3" />
                      <span>{language === 'id' ? 'Foto Siap Diakses' : 'Photos Ready'}</span>
                    </span>
                  )}
                </div>

                <h1 className="text-xl sm:text-2xl font-black text-white tracking-tight">
                  {isUnlocked && lead?.name ? `Halo, ${lead.name}! 🎉` : (event?.title || 'Event Photo Session')}
                </h1>

                <p className="text-xs font-bold text-gray-200 mt-1 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <span>{event?.title}</span>
                  {event?.date ? (
                    <span>
                      • {new Date(event.date).toLocaleDateString(language === 'id' ? 'id-ID' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })}
                    </span>
                  ) : null}
                  {event?.location ? <span>• {event.location}</span> : null}
                </p>
              </div>
            </div>

            {/* Quick Actions (Share & Master ZIP Download) */}
            <div className="w-full md:w-auto flex flex-col sm:flex-row items-center gap-2.5 shrink-0">
              <button
                type="button"
                onClick={handleShareSession}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-3 rounded-xl border-2 border-white/60 bg-white/10 hover:bg-white/20 text-white text-xs font-black uppercase tracking-wider transition-all"
                title="Bagikan ke WhatsApp atau Media Sosial"
              >
                <Share2 className="w-4 h-4 text-[#FFCF36]" />
                <span>{language === 'id' ? 'Bagikan Foto' : 'Share Photos'}</span>
              </button>

              {isUnlocked && downloadAllUrl ? (
                <a
                  href={downloadAllUrl}
                  download
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl border-2 border-[#233958] bg-[#FFCF36] hover:bg-[#f5c123] text-[#233958] text-xs font-black uppercase tracking-wider shadow-[3px_3px_0_#000] hover:translate-y-[-1px] transition-all"
                >
                  <FileArchive className="w-4 h-4 text-[#233958]" />
                  <span>{language === 'id' ? 'Unduh Semua (ZIP)' : 'Download All (ZIP)'}</span>
                </a>
              ) : null}
            </div>
          </div>

          {/* Ticket Notch & Dashed Divider */}
          <div className="relative border-b-2 border-dashed border-[#233958]/25 bg-[#FFF5DC] py-2 px-6 flex items-center justify-between text-[11px] font-mono font-bold text-[#233958]/70">
            <span>✦ KONTEN DIGITAL TERVERIFIKASI</span>
            <span>POWERPLAY 3.0 · CAM. ✦</span>
          </div>

          {/* Master Media Vault Body */}
          <div className="p-5 sm:p-7 bg-white">
            {isPendingUpload ? (
              <div className="py-12 px-6 sm:px-10 text-center bg-[#FFFDF7] rounded-2xl border-2 sm:border-3 border-dashed border-[#233958]/30">
                <div className="w-16 h-16 rounded-2xl bg-[#FFCF36] border-2 border-[#233958] flex items-center justify-center mx-auto mb-4 shadow-[3px_3px_0_#233958]">
                  <RefreshCw className="w-8 h-8 text-[#233958] animate-spin" />
                </div>
                <h3 className="text-lg sm:text-xl font-black text-[#233958]">
                  {language === 'id' ? 'Sesi Foto Terdaftar! Media Sedang Ditransmisikan' : 'Photo Session Registered! Syncing Media'}
                </h3>
                <p className="text-xs sm:text-sm font-bold text-[#233958]/80 max-w-lg mx-auto mt-2 leading-relaxed">
                  {language === 'id'
                    ? 'Bilik foto venue sedang mengunggah foto strip beresolusi tinggi, rekaman animasi 30 FPS, dan klip video live secara aman ke server. Halaman ini akan memuat seluruh media secara otomatis dalam beberapa saat.'
                    : 'The venue photobooth is securely uploading your high-resolution strip, 30 FPS animated recording, and live video clips to the server. This page will update automatically once completed.'}
                </p>
                <div className="mt-6 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-white border-2 border-[#233958] text-xs font-mono font-bold shadow-[2px_2px_0_#233958]">
                  <span className="w-2.5 h-2.5 rounded-full bg-amber-400 animate-ping" />
                  <span>{language === 'id' ? 'Memeriksa berkas setiap 3 detik…' : 'Checking files every 3 seconds…'}</span>
                </div>
              </div>
            ) : (
              <>
                {/* Navigation Tabs, Filter Mode Toggle & Actions */}
                <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-3 pb-4 border-b-2 border-[#233958]/15 mb-6">
            <div className="flex flex-wrap items-center gap-2">
              <div className="flex items-center gap-1.5 p-1.5 bg-[#FFF5DC] rounded-xl border-2 border-[#233958] overflow-x-auto">
                {(files?.gifUrl || files?.webmUrl) && (
                  <button
                    type="button"
                    onClick={() => setActiveMediaTab('animated')}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap ${
                      activeMediaTab === 'animated'
                        ? 'bg-[#233958] text-[#FFCF36] border-2 border-[#233958] shadow-[2px_2px_0_#233958]'
                        : 'bg-white text-[#233958] hover:bg-[#FFCF36]/30 border border-[#233958]/30 font-bold'
                    }`}
                  >
                    <Film className="w-3.5 h-3.5 text-[#FFCF36]" />
                    <span>{language === 'id' ? 'Video Strip Gerak' : 'Moving Video Strip'}</span>
                    <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse" />
                  </button>
                )}

                {files?.stripUrl && (
                  <button
                    type="button"
                    onClick={() => setActiveMediaTab('strip')}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap ${
                      activeMediaTab === 'strip'
                        ? 'bg-[#233958] text-[#FFCF36] border-2 border-[#233958] shadow-[2px_2px_0_#233958]'
                        : 'bg-white text-[#233958] hover:bg-[#FFCF36]/30 border border-[#233958]/30 font-bold'
                    }`}
                  >
                    <ImageIcon className="w-3.5 h-3.5 text-[#233958]" />
                    <span>{language === 'id' ? 'Foto Strip Cetak (HD)' : 'Framed Print Strip'}</span>
                  </button>
                )}

                {((files?.rawStills && files.rawStills.length > 0) || (files?.rawVideos && files.rawVideos.length > 0)) && (
                  <button
                    type="button"
                    onClick={() => setActiveMediaTab('takes')}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap ${
                      activeMediaTab === 'takes'
                        ? 'bg-[#233958] text-[#FFCF36] border-2 border-[#233958] shadow-[2px_2px_0_#233958]'
                        : 'bg-white text-[#233958] hover:bg-[#FFCF36]/30 border border-[#233958]/30 font-bold'
                    }`}
                  >
                    <Camera className="w-3.5 h-3.5 text-[#233958]" />
                    <span>{language === 'id' ? 'Foto & Klip Satuan' : 'Individual Takes'} ({(files.rawStills?.length || 0) + (files.rawVideos?.length || 0)})</span>
                  </button>
                )}

                {files?.stripUrl && (
                  <button
                    type="button"
                    onClick={() => setActiveMediaTab('story')}
                    className={`inline-flex items-center gap-2 px-4 py-2 rounded-lg text-xs font-black uppercase tracking-wider transition-all whitespace-nowrap ${
                      activeMediaTab === 'story'
                        ? 'bg-[#233958] text-[#FFCF36] border-2 border-[#233958] shadow-[2px_2px_0_#233958]'
                        : 'bg-white text-[#233958] hover:bg-[#FFCF36]/30 border border-[#233958]/30 font-bold'
                    }`}
                  >
                    <Smartphone className="w-3.5 h-3.5 text-[#FFCF36]" />
                    <span>{language === 'id' ? 'Format IG Story (9:16)' : 'Story Format (9:16)'}</span>
                  </button>
                )}
              </div>

              {/* Filter vs Clean Original Toggle (Shown if original version is available) */}
              {hasOriginal && (
                <div className="flex items-center gap-1 p-1 bg-[#FFF5DC] rounded-xl border-2 border-[#233958] shadow-xs">
                  <button
                    type="button"
                    onClick={() => setFilterMode('filtered')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider transition-all ${
                      filterMode === 'filtered'
                        ? 'bg-[#233958] text-[#FFCF36] border border-[#233958] shadow-xs'
                        : 'bg-white text-[#233958] hover:bg-[#FFCF36]/30 font-bold'
                    }`}
                  >
                    <Sparkles className="w-3.5 h-3.5 text-[#FFCF36]" />
                    <span>{language === 'id' ? 'Dengan Filter' : 'Filtered'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setFilterMode('original')}
                    className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-black uppercase tracking-wider transition-all ${
                      filterMode === 'original'
                        ? 'bg-[#233958] text-[#FFCF36] border border-[#233958] shadow-xs'
                        : 'bg-white text-[#233958] hover:bg-[#FFCF36]/30 font-bold'
                    }`}
                  >
                    <Camera className="w-3.5 h-3.5 text-[#233958]" />
                    <span>{language === 'id' ? 'Original (Warna Asli)' : 'Clean Original'}</span>
                  </button>
                </div>
              )}
            </div>

            {/* Quick Actions for Current Tab */}
            <div className="flex flex-wrap items-center gap-2 self-end sm:self-auto">
              {activeMediaTab === 'animated' && activeWebmUrl && (
                <a
                  href={getDownloadUrl(activeWebmUrl)}
                  download={`cam-video-strip-${filterMode}.webm`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border-2 border-[#233958] bg-[#FFCF36] hover:bg-[#f5c123] text-[#233958] text-xs font-black uppercase tracking-wider transition-all shadow-[2px_2px_0_#233958]"
                >
                  <Download className="w-3.5 h-3.5 text-[#233958]" />
                  <span>{language === 'id' ? `Unduh Video (${filterMode === 'original' ? 'Original' : 'Filter'})` : `Download Video (${filterMode})`}</span>
                </a>
              )}
              {activeMediaTab === 'animated' && activeGifUrl && (
                <a
                  href={getDownloadUrl(activeGifUrl)}
                  download={`cam-animated-strip-${filterMode}.gif`}
                  className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border-2 border-[#233958] bg-white hover:bg-gray-50 text-[#233958] text-xs font-black uppercase tracking-wider transition-all shadow-[2px_2px_0_#233958]"
                >
                  <Download className="w-3.5 h-3.5 text-[#233958]" />
                  <span>{language === 'id' ? `Unduh GIF (${filterMode === 'original' ? 'Original' : 'Filter'})` : `Download GIF (${filterMode})`}</span>
                </a>
              )}
              {activeMediaTab === 'strip' && activeStripUrl && (
                <a
                  href={getDownloadUrl(activeStripUrl)}
                  download={`cam-photo-strip-${filterMode}.png`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border-2 border-[#233958] bg-[#FFCF36] hover:bg-[#f5c123] text-[#233958] text-xs font-black uppercase tracking-wider transition-all shadow-[2px_2px_0_#233958]"
                >
                  <Download className="w-3.5 h-3.5 text-[#233958]" />
                  <span>{language === 'id' ? `Unduh Foto Strip (${filterMode === 'original' ? 'Original' : 'Filter'})` : `Download Strip (${filterMode})`}</span>
                </a>
              )}
              {activeMediaTab === 'story' && storyImageUrl && (
                <a
                  href={storyImageUrl}
                  download={`cam-story-9x16-${filterMode}.jpg`}
                  className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl border-2 border-[#233958] bg-[#FFCF36] hover:bg-[#f5c123] text-[#233958] text-xs font-black uppercase tracking-wider transition-all shadow-[2px_2px_0_#233958]"
                >
                  <Download className="w-3.5 h-3.5 text-[#233958]" />
                  <span>{language === 'id' ? `Unduh Story 9:16 (${filterMode === 'original' ? 'Original' : 'Filter'})` : `Download Story (${filterMode})`}</span>
                </a>
              )}
            </div>
          </div>

          {/* Tab 1: Animated Strip Showcase */}
          {activeMediaTab === 'animated' && (files?.gifUrl || files?.webmUrl) && (
            <div className="flex flex-col items-center">
              <div className="w-full bg-[#FFFDF7] rounded-xl p-6 sm:p-10 flex flex-col items-center justify-center relative min-h-[500px] border-2 border-[#233958] shadow-inner">
                {/* Format Toggle Pill: Smooth Video vs Looping GIF */}
                <div className="mb-4 flex flex-wrap items-center justify-center gap-2">
                  <div className="inline-flex items-center p-1 rounded-full border-2 border-[#233958] bg-[#FFF5DC] shadow-xs">
                    {files.webmUrl && (
                      <button
                        type="button"
                        onClick={() => setAnimationFormat('video')}
                        className={`px-3 py-1 rounded-full text-xs font-mono font-black uppercase transition-all ${
                          animationFormat === 'video'
                            ? 'bg-[#233958] text-[#FFCF36] shadow-xs'
                            : 'text-[#233958] hover:bg-black/5'
                        }`}
                      >
                        🎬 Video Strip (30 FPS Smooth)
                      </button>
                    )}
                    {files.gifUrl && (
                      <button
                        type="button"
                        onClick={() => setAnimationFormat('gif')}
                        className={`px-3 py-1 rounded-full text-xs font-mono font-black uppercase transition-all ${
                          animationFormat === 'gif'
                            ? 'bg-[#233958] text-[#FFCF36] shadow-xs'
                            : 'text-[#233958] hover:bg-black/5'
                        }`}
                      >
                        🎞️ Animasi GIF (Loop)
                      </button>
                    )}
                  </div>
                </div>

                <div className="relative group max-h-[72vh] flex items-center justify-center">
                  {animationFormat === 'video' && activeWebmUrl ? (
                    <video
                      key={activeWebmUrl}
                      src={activeWebmUrl}
                      autoPlay
                      loop
                      muted
                      playsInline
                      controls
                      className="max-h-[68vh] w-auto max-w-full object-contain rounded-sm drop-shadow-[0_20px_40px_rgba(35,57,88,0.28)] border-2 border-[#233958]/20"
                    />
                  ) : activeGifUrl ? (
                    <img
                      key={activeGifUrl}
                      src={activeGifUrl}
                      alt="Animated Live Strip"
                      className="max-h-[68vh] w-auto max-w-full object-contain rounded-sm drop-shadow-[0_20px_40px_rgba(35,57,88,0.28)] border-2 border-[#233958]/20 transition-transform duration-200 group-hover:scale-[1.01]"
                    />
                  ) : activeWebmUrl ? (
                    <video
                      key={activeWebmUrl}
                      src={activeWebmUrl}
                      autoPlay
                      loop
                      muted
                      playsInline
                      controls
                      className="max-h-[68vh] w-auto max-w-full object-contain rounded-sm drop-shadow-[0_20px_40px_rgba(35,57,88,0.28)] border-2 border-[#233958]/20"
                    />
                  ) : null}
                </div>

                <p className="text-[11px] font-bold text-[#233958]/70 mt-5 text-center font-mono">
                  {language === 'id'
                    ? '✦ Video animasi live motion strip bergerak mulus 30 FPS dengan warna TrueColor alami ✦'
                    : '✦ Synchronized 30 FPS TrueColor live motion strip with natural fluid movement ✦'}
                </p>
              </div>
            </div>
          )}

          {/* Tab 2: Still Strip Showcase */}
          {activeMediaTab === 'strip' && activeStripUrl && (
            <div className="flex flex-col items-center">
              <div className="w-full bg-[#FFFDF7] rounded-xl p-6 sm:p-10 flex flex-col items-center justify-center relative min-h-[500px] border-2 border-[#233958] shadow-inner">
                <div className="mb-4 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border-2 border-[#233958] bg-[#FFCF36] text-[#233958] text-[11px] font-mono font-black shadow-[2px_2px_0_#233958]">
                  <Sparkles className="w-3.5 h-3.5 text-[#233958]" />
                  <span>HASIL CETAK RESMI ({filterMode === 'original' ? 'WARNA ASLI / CLEAN' : 'DENGAN FILTER'})</span>
                </div>

                <div className="relative group max-h-[72vh] flex items-center justify-center">
                  <img
                    key={activeStripUrl}
                    src={activeStripUrl}
                    alt="Framed Photo Strip"
                    className="max-h-[68vh] w-auto max-w-full object-contain rounded-sm drop-shadow-[0_20px_40px_rgba(35,57,88,0.28)] border-2 border-[#233958]/20 transition-transform duration-200 group-hover:scale-[1.01]"
                  />
                </div>

                <p className="text-[11px] font-bold text-[#233958]/70 mt-5 text-center font-mono">
                  {language === 'id'
                    ? '✦ Format cetak strip resolusi tinggi siap dipamerkan atau dibagikan ke media sosial ✦'
                    : '✦ High definition photo strip ready for printing or social sharing ✦'}
                </p>
              </div>
            </div>
          )}

          {/* Tab 3: Raw Takes & Clips */}
          {activeMediaTab === 'takes' && (
            <div className="space-y-6">
              {activeRawStills.length > 0 && (
                <div>
                  <h4 className="text-xs font-black text-[#233958] uppercase tracking-wider mb-3 flex items-center gap-2">
                    <Camera className="w-4 h-4 text-[#233958]" />
                    <span>{language === 'id' ? 'Foto Satuan' : 'Raw Photos'} ({activeRawStills.length} Foto · {filterMode === 'original' ? 'Original' : 'Filter'})</span>
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                    {activeRawStills.map((src, idx) => (
                      <div
                        key={idx}
                        className="group relative rounded-xl border-2 border-[#233958] overflow-hidden bg-white flex flex-col justify-between shadow-[3px_3px_0_#233958] hover:shadow-[4px_4px_0_#233958] transition-all"
                      >
                        <div className="relative aspect-[4/3] w-full overflow-hidden bg-black/5">
                          <img
                            src={src}
                            alt={`Raw Photo ${idx + 1}`}
                            className="w-full h-full object-cover transition-transform group-hover:scale-105 duration-200"
                          />
                          <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-full bg-[#FFCF36] border border-[#233958] text-[#233958] text-[9px] font-mono font-black">
                            Foto #{idx + 1}
                          </span>
                        </div>
                        <div className="p-2.5 bg-white flex items-center justify-between border-t-2 border-[#233958]">
                          <span className="text-[11px] font-mono font-black text-[#233958]">
                            Pose {idx + 1}
                          </span>
                          <a
                            href={getDownloadUrl(src)}
                            download={`raw-photo-${idx + 1}-${filterMode}.png`}
                            className="p-1.5 rounded-lg border-2 border-[#233958] bg-[#FFCF36] hover:bg-[#f5c123] text-[#233958] shadow-[1px_1px_0_#233958] transition-colors"
                            title="Unduh foto HD ini"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {activeRawVideos.length > 0 && (
                <div className="pt-4 border-t-2 border-[#233958]/15">
                  <h4 className="text-xs font-black text-[#233958] uppercase tracking-wider mb-3 flex items-center gap-2">
                    <Film className="w-4 h-4 text-[#233958]" />
                    <span>{language === 'id' ? 'Klip Video Bergerak' : 'Moving Video Clips'} ({activeRawVideos.length} Klip · {filterMode === 'original' ? 'Original' : 'Filter'})</span>
                  </h4>
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                    {activeRawVideos.map((videoSrc, idx) => (
                      <div
                        key={idx}
                        className="group relative rounded-xl border-2 border-[#233958] overflow-hidden bg-white flex flex-col justify-between shadow-[3px_3px_0_#233958] hover:shadow-[4px_4px_0_#233958] transition-all"
                      >
                        <div className="relative aspect-[4/3] w-full overflow-hidden bg-black/5">
                          <video
                            src={videoSrc}
                            autoPlay
                            loop
                            muted
                            playsInline
                            controls
                            style={{
                              filter:
                                filterMode === 'filtered' && sessionDetail?.metadata?.filterType
                                  ? resolveFilterCss(sessionDetail.metadata.filterType)
                                  : undefined,
                            }}
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-full bg-[#FFCF36] border border-[#233958] text-[#233958] text-[9px] font-mono font-black pointer-events-none">
                            Klip #{idx + 1}
                          </span>
                        </div>
                        <div className="p-2.5 bg-white flex items-center justify-between border-t-2 border-[#233958]">
                          <span className="text-[11px] font-mono font-black text-[#233958]">
                            Pose {idx + 1} (Klip)
                          </span>
                          <a
                            href={getDownloadUrl(videoSrc)}
                            download={`raw-clip-${idx + 1}-${filterMode}.${videoSrc.includes('.mp4') ? 'mp4' : 'webm'}`}
                            className="p-1.5 rounded-lg border-2 border-[#233958] bg-[#FFCF36] hover:bg-[#f5c123] text-[#233958] shadow-[1px_1px_0_#233958] transition-colors"
                            title="Unduh klip video ini"
                          >
                            <Download className="w-3.5 h-3.5" />
                          </a>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </div>
          )}

          {/* Tab 4: 9:16 Story Poster Showcase */}
          {activeMediaTab === 'story' && activeStripUrl && (
            <div className="flex flex-col items-center">
              <div className="w-full bg-[#111B27] rounded-xl p-4 sm:p-8 flex flex-col items-center justify-center relative min-h-[500px] border-2 border-[#233958] shadow-inner">
                <div className="mb-4 inline-flex items-center gap-2 px-3.5 py-1.5 rounded-full border-2 border-[#FFCF36] bg-[#233958] text-[#FFCF36] text-[11px] font-mono font-black shadow-[2px_2px_0_#FFCF36]">
                  <Smartphone className="w-3.5 h-3.5 text-[#FFCF36]" />
                  <span>FORMAT VERTIKAL 9:16 (SIAP INSTAGRAM STORY & TIKTOK)</span>
                </div>

                <div className="relative group max-h-[72vh] flex items-center justify-center">
                  {storyImageUrl ? (
                    <img
                      key={storyImageUrl}
                      src={storyImageUrl}
                      alt="Story Format 9:16"
                      className="max-h-[68vh] w-auto max-w-full object-contain rounded-xl drop-shadow-[0_20px_40px_rgba(0,0,0,0.5)] border-2 border-[#FFCF36]/40 transition-transform duration-200 group-hover:scale-[1.01]"
                    />
                  ) : (
                    <div className="flex flex-col items-center justify-center p-12 text-white">
                      <RefreshCw className="w-8 h-8 text-[#FFCF36] animate-spin mb-3" />
                      <span className="text-xs font-mono font-bold">Menyiapkan poster Story 9:16...</span>
                    </div>
                  )}
                </div>

                {storyImageUrl && (
                  <div className="mt-5 flex items-center gap-3">
                    <a
                      href={storyImageUrl}
                      download={`cam-story-9x16-${filterMode}.jpg`}
                      className="inline-flex items-center gap-2 px-6 py-3 rounded-xl border-2 border-[#233958] bg-[#FFCF36] hover:bg-[#f5c123] text-[#233958] text-xs font-black uppercase tracking-wider transition-all shadow-[3px_3px_0_#000] hover:translate-y-[-1px]"
                    >
                      <Download className="w-4 h-4 text-[#233958]" />
                      <span>{language === 'id' ? 'Unduh Foto Story (1080×1920)' : 'Download Story (1080×1920)'}</span>
                    </a>
                  </div>
                )}

                <p className="text-[11px] font-bold text-gray-300 mt-4 text-center font-mono">
                  {language === 'id'
                    ? '✦ Resolusi murni 1080×1920 piksel langsung pas untuk Story tanpa perlu crop manual ✦'
                    : '✦ Pure 1080×1920 px resolution perfectly fits Story frames without cropping ✦'}
                </p>
              </div>
            </div>
          )}
              </>
            )}
          </div>
        </section>

        {/* Lead Form Card for ZIP Archive & Registration */}
        {!isUnlocked && (
          <div className="bg-white rounded-2xl border-2 sm:border-3 border-[#233958] p-6 sm:p-8 shadow-[5px_5px_0_#233958]">
            {isPendingUpload && (
              <div className="mb-6 p-4 rounded-xl bg-amber-50 border-2 border-amber-300 text-amber-900 text-xs font-bold flex items-center gap-3">
                <RefreshCw className="w-5 h-5 text-amber-600 animate-spin shrink-0" />
                <div>
                  <span className="font-black block uppercase tracking-wide text-amber-950">
                    {language === 'id' ? 'Media Sedang Disinkronkan Dari Bilik Venue' : 'Media Is Syncing From Venue Booth'}
                  </span>
                  <span>
                    {language === 'id'
                      ? 'Bilik foto sedang mentransfer berkas resolusi tinggi ke server. Isi data diri Anda di bawah ini sekarang agar galeri Anda terbuka otomatis begitu selesai diunggah!'
                      : 'The photobooth is currently transmitting high-res files. Fill in your details below now so your photos open automatically once ready!'}
                  </span>
                </div>
              </div>
            )}
            <div className="text-center pb-5 border-b-2 border-[#233958]/15 mb-6">
              <div className="w-12 h-12 rounded-xl border-2 border-[#233958] bg-[#FFCF36] text-[#233958] flex items-center justify-center mx-auto mb-3 shadow-[2px_2px_0_#233958]">
                <FileArchive className="w-6 h-6 text-[#233958]" />
              </div>
              <h3 className="text-lg sm:text-xl font-black text-[#233958]">
                {language === 'id' ? 'Buka Seluruh Berkas & Arsip ZIP' : 'Unlock Full Resolution & ZIP Archive'}
              </h3>
              <p className="text-xs text-[#233958]/70 font-bold mt-1.5 max-w-md mx-auto leading-relaxed">
                {language === 'id'
                  ? 'Isi data diri untuk membuka seluruh foto resolusi penuh dan mencatat pengambilan kepada panitia.'
                  : 'Enter your details to unlock full resolution files and register pickup with the organizers.'}
              </p>
            </div>

            {formError && (
              <div className="mb-5 p-3.5 rounded-xl bg-red-50 border-2 border-red-500 text-red-700 text-xs font-bold flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                <span>{formError}</span>
              </div>
            )}

            <form onSubmit={handleUnlockSubmit} className="space-y-4 max-w-lg mx-auto">
              <div>
                <label className="block text-xs font-black text-[#233958] mb-1.5 uppercase tracking-wide">
                  {language === 'id' ? 'Nama Lengkap' : 'Full Name'} <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <User className="w-4 h-4 text-[#233958]/50 absolute left-3.5 top-3 pointer-events-none" />
                  <input
                    type="text"
                    required
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    placeholder="Contoh: Rian Pratama"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border-2 border-[#233958] bg-[#FFFDF7] text-xs font-bold text-[#233958] placeholder-[#233958]/40 shadow-2xs focus:shadow-[2px_2px_0_#233958] focus:outline-none transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-black text-[#233958] mb-1.5 uppercase tracking-wide">
                  {language === 'id' ? 'Nomor WhatsApp / HP' : 'WhatsApp Number'} <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <Phone className="w-4 h-4 text-[#233958]/50 absolute left-3.5 top-3 pointer-events-none" />
                  <input
                    type="tel"
                    required
                    value={phone}
                    onChange={(e) => handlePhoneChange(e.target.value)}
                    placeholder="0812-3456-7890"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border-2 border-[#233958] bg-[#FFFDF7] text-xs font-bold text-[#233958] placeholder-[#233958]/40 shadow-2xs focus:shadow-[2px_2px_0_#233958] focus:outline-none transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-black text-[#233958] mb-1.5 uppercase tracking-wide">
                  {language === 'id' ? 'Alamat Email' : 'Email Address'} <span className="text-red-500">*</span>
                </label>
                <div className="relative">
                  <Mail className="w-4 h-4 text-[#233958]/50 absolute left-3.5 top-3 pointer-events-none" />
                  <input
                    type="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="nama@email.com"
                    className="w-full pl-10 pr-3.5 py-2.5 rounded-xl border-2 border-[#233958] bg-[#FFFDF7] text-xs font-bold text-[#233958] placeholder-[#233958]/40 shadow-2xs focus:shadow-[2px_2px_0_#233958] focus:outline-none transition-all"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-black text-[#233958] mb-1.5 uppercase tracking-wide">
                  {language === 'id' ? 'Jenis Kelamin' : 'Gender'} <span className="text-red-500">*</span>
                </label>
                <div className="grid grid-cols-2 gap-3">
                  {(['Laki-laki', 'Perempuan'] as const).map((opt) => (
                    <button
                      key={opt}
                      type="button"
                      onClick={() => setGender(opt)}
                      className={`py-2.5 px-3 rounded-xl border-2 border-[#233958] text-xs font-black uppercase tracking-wider flex items-center justify-center gap-2 transition-all ${
                        gender === opt
                          ? 'bg-[#233958] text-[#FFCF36] shadow-[2px_2px_0_#233958]'
                          : 'bg-white text-[#233958] hover:bg-[#FFCF36]/20'
                      }`}
                    >
                      <span>{opt}</span>
                      {gender === opt && <Check className="w-3.5 h-3.5 text-[#FFCF36]" />}
                    </button>
                  ))}
                </div>
              </div>

              <div className="pt-2">
                <button
                  type="submit"
                  disabled={submitting}
                  className="w-full py-3.5 px-4 rounded-xl border-2 border-[#233958] bg-[#233958] hover:bg-[#1a2b40] text-[#FFCF36] text-xs font-black uppercase tracking-wider shadow-[3px_3px_0_#233958] transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                >
                  {submitting ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin text-[#FFCF36]" />
                      <span>Menyimpan data…</span>
                    </>
                  ) : (
                    <>
                      <span>{language === 'id' ? 'Buka Unduhan ZIP & Rekap' : 'Unlock ZIP & All Photos'}</span>
                      <ArrowRight className="w-4 h-4 text-[#FFCF36]" />
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        )}

        {/* 3. Individual Raw Photos Grid (Shown below when not already in takes tab) */}
        {activeMediaTab !== 'takes' && files?.rawStills && files.rawStills.length > 0 && (
          <section className="bg-white rounded-2xl border-2 sm:border-3 border-[#233958] p-6 shadow-[5px_5px_0_#233958]">
            <div className="pb-3 border-b-2 border-[#233958]/15 mb-4">
              <h3 className="text-base font-black text-[#233958] flex items-center gap-2">
                <Camera className="w-4 h-4 text-[#233958]" />
                <span>{language === 'id' ? 'Foto Raw Satuan' : 'Raw Photos'} ({files.rawStills.length} Foto)</span>
              </h3>
              <p className="text-xs font-bold text-[#233958]/70 mt-0.5">
                {language === 'id' ? 'Foto asli per jepretan sebelum dipasang ke bingkai.' : 'Original single shots before frame composition.'}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {files.rawStills.map((src, idx) => (
                <div
                  key={idx}
                  className="group relative rounded-xl border-2 border-[#233958] overflow-hidden bg-white flex flex-col justify-between shadow-[3px_3px_0_#233958] hover:shadow-[4px_4px_0_#233958] transition-all"
                >
                  <div className="relative aspect-[4/3] w-full overflow-hidden bg-black/5">
                    <img
                      src={src}
                      alt={`Raw Photo ${idx + 1}`}
                      className="w-full h-full object-cover transition-transform group-hover:scale-105 duration-200"
                    />
                    <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-full bg-[#FFCF36] border border-[#233958] text-[#233958] text-[9px] font-mono font-black">
                      Foto #{idx + 1}
                    </span>
                  </div>
                  <div className="p-2.5 bg-white flex items-center justify-between border-t-2 border-[#233958]">
                    <span className="text-[11px] font-mono font-black text-[#233958]">
                      Take {idx + 1}
                    </span>
                    <a
                      href={src}
                      download={`raw-photo-${idx + 1}.jpg`}
                      className="p-1.5 rounded-lg border-2 border-[#233958] bg-[#FFCF36] hover:bg-[#f5c123] text-[#233958] shadow-[1px_1px_0_#233958] transition-colors"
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

        {/* 4. Individual Live Video Clips Grid (Shown below when not already in takes tab) */}
        {activeMediaTab !== 'takes' && files?.rawVideos && files.rawVideos.length > 0 && (
          <section className="bg-white rounded-2xl border-2 sm:border-3 border-[#233958] p-6 shadow-[5px_5px_0_#233958]">
            <div className="pb-3 border-b-2 border-[#233958]/15 mb-4">
              <h3 className="text-base font-black text-[#233958] flex items-center gap-2">
                <Film className="w-4 h-4 text-[#233958]" />
                <span>{language === 'id' ? 'Live Video Clips' : 'Live Video Takes'} ({files.rawVideos.length} Klip)</span>
              </h3>
              <p className="text-xs font-bold text-[#233958]/70 mt-0.5">
                {language === 'id' ? 'Klip video live bergerak 3.2 detik per jepretan foto.' : 'Live 3.2s video clip per photo take.'}
              </p>
            </div>

            <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
              {files.rawVideos.map((videoSrc, idx) => (
                <div
                  key={idx}
                  className="group relative rounded-xl border-2 border-[#233958] overflow-hidden bg-white flex flex-col justify-between shadow-[3px_3px_0_#233958] hover:shadow-[4px_4px_0_#233958] transition-all"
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
                    <span className="absolute bottom-1.5 left-1.5 px-2 py-0.5 rounded-full bg-[#FFCF36] border border-[#233958] text-[#233958] text-[9px] font-mono font-black">
                      Klip #{idx + 1}
                    </span>
                  </div>
                  <div className="p-2.5 bg-white flex items-center justify-between border-t-2 border-[#233958]">
                    <span className="text-[11px] font-mono font-black text-[#233958]">
                      Live {idx + 1}
                    </span>
                    <a
                      href={videoSrc}
                      download={`raw-video-${idx + 1}.webm`}
                      className="p-1.5 rounded-lg border-2 border-[#233958] bg-[#FFCF36] hover:bg-[#f5c123] text-[#233958] shadow-[1px_1px_0_#233958] transition-colors"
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
          <div className="bg-[#FFCF36] border-2 sm:border-3 border-[#233958] rounded-2xl p-5 sm:p-6 shadow-[5px_5px_0_#233958] flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-[#233958] text-[#FFCF36] border-2 border-[#233958] flex items-center justify-center shrink-0 shadow-[2px_2px_0_#233958]">
                <Sparkles className="w-5 h-5 text-[#FFCF36]" />
              </div>
              <div>
                <h4 className="text-sm font-black text-[#233958]">
                  {language === 'id' ? 'Ingin mencari foto Anda lainnya di seluruh event ini?' : 'Find more of your photos across this event?'}
                </h4>
                <p className="text-xs font-bold text-[#233958]/80 mt-0.5">
                  {language === 'id'
                    ? 'Gunakan fitur pencarian wajah cerdas dengan swafoto untuk menemukan semua momen Anda.'
                    : 'Use intelligent face search with a quick selfie to discover all your event memories.'}
                </p>
              </div>
            </div>

            <Link
              href={`/events/${event.slug}`}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl border-2 border-[#233958] bg-[#233958] hover:bg-[#1a2b40] text-white text-xs font-black uppercase tracking-wider transition-all shadow-[2px_2px_0_#233958] flex items-center justify-center gap-1.5 shrink-0"
            >
              <span>{language === 'id' ? 'Buka Galeri Acara' : 'Open Event Gallery'}</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#FFCF36]" />
            </Link>
          </div>
        )}
      </main>

      {/* Footer */}
      <footer className="mt-auto py-6 border-t-2 border-[#233958] bg-[#FFF5DC] text-center text-xs font-mono font-bold text-[#233958]">
        <p>
          CAM. · POWERPLAY 3.0 · COMMERCIAL PHOTOBOOTH & EVENT MEMORY VAULT
        </p>
      </footer>
    </div>
  );
}

export default function BoothClaimPortalPage({
  params,
}: {
  params?: any;
}) {
  const routeParams = useParams();
  const token = (
    typeof routeParams?.token === 'string'
      ? routeParams.token
      : Array.isArray(routeParams?.token)
      ? routeParams.token[0]
      : ''
  ).trim();

  return (
    <Suspense
      fallback={
        <div className="min-h-screen bg-[#FFF5DC] flex flex-col items-center justify-center p-4">
          <div className="w-12 h-12 rounded-full border-4 border-[#233958] border-t-transparent animate-spin mb-4" />
          <h2 className="text-base font-black text-[#233958]">Memuat galeri foto Anda…</h2>
          <p className="text-xs font-bold text-[#233958]/70 mt-1">Menghubungkan ke sesi photobooth</p>
        </div>
      }
    >
      <ClaimPortalContent token={token} />
    </Suspense>
  );
}
