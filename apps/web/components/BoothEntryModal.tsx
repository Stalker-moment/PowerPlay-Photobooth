'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Camera, CheckCircle2, Clock, Layers, Sparkles, X, ArrowRight, ShieldCheck, Video } from 'lucide-react';
import { useLanguage } from './LanguageProvider';

interface BoothEntryModalProps {
  isOpen: boolean;
  onClose: () => void;
  onStartSession: (selectedMode: 'MODEL_1' | 'MODEL_2') => void;
  eventTitle?: string;
  eventLocation?: string;
  eventDate?: string;
  initialMode?: 'MODEL_1' | 'MODEL_2';
}

export default function BoothEntryModal({
  isOpen,
  onClose,
  onStartSession,
  eventTitle = 'CAM. Event Photobooth',
  eventLocation = 'Main Event Area',
  eventDate = 'Hari ini',
  initialMode = 'MODEL_1',
}: BoothEntryModalProps) {
  const { t } = useLanguage();
  const [selectedMode, setSelectedMode] = useState<'MODEL_1' | 'MODEL_2'>(initialMode);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);

  // Initialize camera preview test on open
  useEffect(() => {
    if (!isOpen) {
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      setCameraActive(false);
      setCameraError(null);
      return;
    }

    let isSubscribed = true;

    async function initCamera() {
      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 640 }, height: { ideal: 480 }, facingMode: 'user' },
          audio: false,
        });

        if (!isSubscribed) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          videoRef.current.play().catch(() => {});
        }
        setCameraActive(true);
        setCameraError(null);
      } catch (err: any) {
        console.warn('Camera preview notice:', err);
        if (isSubscribed) {
          setCameraActive(false);
          setCameraError(
            err.name === 'NotAllowedError'
              ? t('Izin kamera belum diberikan. Harap izinkan akses kamera di browser Anda.')
              : t('Kamera tidak terdeteksi. Silakan periksa koneksi webcam Anda.')
          );
        }
      }
    }

    initCamera();

    return () => {
      isSubscribed = false;
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((track) => track.stop());
        streamRef.current = null;
      }
      setCameraActive(false);
    };
  }, [isOpen, t]);

  if (!isOpen) return null;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-[#223751]/80 backdrop-blur-sm p-4 overflow-y-auto animate-in fade-in duration-200"
      role="dialog"
      aria-modal="true"
      aria-labelledby="entry-modal-title"
    >
      <div className="relative w-full max-w-xl rounded-2xl bg-white p-6 sm:p-8 shadow-2xl border border-[#BACFE6] text-[#223751] my-8">
        {/* Close Button */}
        <button type="button"
          onClick={onClose}
          className="cam-icon-button absolute right-5 top-5 rounded-full p-2 text-[#5076AE] hover:bg-[#F3F7FC] hover:text-[#223751] transition-colors"
          aria-label={t("Tutup")}
        >
          <X size={20} />
        </button>

        {/* Event Header */}
        <div className="space-y-1 pr-8">
          <div className="inline-flex items-center gap-2 rounded-full bg-[#DDEAF8] px-3 py-1 text-xs font-semibold text-[#1E3A5F]">
            <Sparkles size={13} />
            <span>{eventDate} · {eventLocation}</span>
          </div>
          <h2 id="entry-modal-title" className="text-2xl font-bold tracking-tight text-[#223751]">
            {eventTitle}
          </h2>
          <p className="text-sm text-[#5076AE]">
            {t("Konfirmasi dan persiapan sebelum Anda melangkah ke dalam bilik foto.")}
          </p>
        </div>

        {/* Live Camera Preview Check */}
        <div className="mt-5 rounded-xl border border-[#BACFE6] bg-[#F3F7FC] p-4">
          <div className="flex items-center justify-between mb-2.5">
            <span className="text-xs font-semibold uppercase tracking-wider text-[#5076AE] flex items-center gap-1.5">
              <Video size={14} />
              {t("Pengecekan Kamera Langsung")}
            </span>
            {cameraActive ? (
              <span className="inline-flex items-center gap-1 text-xs font-semibold text-emerald-700 bg-emerald-50 px-2.5 py-0.5 rounded-full border border-emerald-200">
                <CheckCircle2 size={12} />
                {t("Kamera Siap")}
              </span>
            ) : (
              <span className="text-xs font-medium text-amber-700 bg-amber-50 px-2 py-0.5 rounded-full">
                {cameraError ? t("Perlu Izin") : t("Menghubungkan…")}
              </span>
            )}
          </div>

          <div className="relative aspect-video w-full overflow-hidden rounded-lg bg-[#223751] shadow-inner flex items-center justify-center">
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              className={`h-full w-full object-cover -scale-x-100 ${!cameraActive ? 'hidden' : ''}`}
            />
            {!cameraActive && (
              <div className="p-4 text-center text-white/80 space-y-2">
                <Camera size={32} className="mx-auto text-[#BACFE6]" />
                <p className="text-xs">{cameraError || t("Menyiapkan pratinjau kamera…")}</p>
              </div>
            )}
          </div>
        </div>

        {/* Model Selection */}
        <div className="mt-5 space-y-3">
          <label className="text-xs font-semibold uppercase tracking-wider text-[#5076AE]">
            {t("Pilih Model Sesi Foto")}
          </label>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            {/* Model 1 Card */}
            <button
              type="button"
              onClick={() => setSelectedMode('MODEL_1')}
              className={`text-left rounded-xl p-3.5 border transition-all ${
                selectedMode === 'MODEL_1'
                  ? 'border-[#5076AE] bg-[#DDEAF8]/40 ring-2 ring-[#5076AE]/30'
                  : 'border-[#BACFE6] bg-white hover:bg-[#F3F7FC]'
              }`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-sm font-bold text-[#223751] flex items-center gap-1.5">
                  <Clock size={15} className="text-[#5076AE]" />
                  {t("Model 1: Burst Time")}
                </span>
                <span className="text-[10px] font-semibold bg-[#223751] text-white px-2 py-0.5 rounded-full">
                  {t("60 Detik")}
                </span>
              </div>
              <p className="text-xs text-[#5076AE] leading-relaxed">
                {t("Foto bebas sebanyak-banyaknya sampai waktu habis. Pilih foto terbaik dan desain frame di akhir.")}
              </p>
            </button>

            {/* Model 2 Card */}
            <button
              type="button"
              onClick={() => setSelectedMode('MODEL_2')}
              className={`text-left rounded-xl p-3.5 border transition-all ${
                selectedMode === 'MODEL_2'
                  ? 'border-[#5076AE] bg-[#DDEAF8]/40 ring-2 ring-[#5076AE]/30'
                  : 'border-[#BACFE6] bg-white hover:bg-[#F3F7FC]'
              }`}
            >
              <div className="flex items-center justify-between mb-1.5">
                <span className="text-sm font-bold text-[#223751] flex items-center gap-1.5">
                  <Layers size={15} className="text-[#5076AE]" />
                  {t("Model 2: Fixed Slot")}
                </span>
                <span className="text-[10px] font-semibold bg-[#5076AE] text-white px-2 py-0.5 rounded-full">
                  {t("Bisa Retake")}
                </span>
              </div>
              <p className="text-xs text-[#5076AE] leading-relaxed">
                {t("Layout dipilih di awal, foto dibatasi sesuai slot dengan fitur foto ulang jika kurang pas. Desain frame di akhir.")}
              </p>
            </button>
          </div>
        </div>

        {/* Kiosk Safety Note */}
        <div className="mt-4 rounded-lg bg-[#F3F7FC] p-3 text-xs text-[#5076AE] flex items-center gap-2">
          <ShieldCheck size={16} className="text-[#5076AE] flex-shrink-0" />
          <span>{t("Setelah masuk, sesi akan terkunci. Anda dapat membatalkan kapan saja melalui tombol Batalkan Sesi.")}</span>
        </div>

        {/* Action Buttons */}
        <div className="mt-6 flex items-center justify-end gap-3 pt-3 border-t border-[#BACFE6]">
          <button
            type="button"
            onClick={onClose}
            className="rounded-xl border border-[#BACFE6] bg-white px-4 py-2.5 text-sm font-semibold text-[#223751] hover:bg-[#F3F7FC] transition-colors"
          >
            {t("Kembali")}
          </button>
          <button
            type="button"
            onClick={() => onStartSession(selectedMode)}
            className="inline-flex items-center justify-center gap-2 rounded-xl bg-[#223751] px-5 py-2.5 text-sm font-semibold text-white shadow hover:bg-[#1E3A5F] transition-all hover:gap-3"
          >
            <Camera size={16} />
            <span>{t("Mulai Sesi Sekarang")}</span>
            <ArrowRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}

