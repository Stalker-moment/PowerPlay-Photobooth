'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  X,
  Camera,
  Upload,
  AlertCircle,
  CheckCircle2,
  RefreshCw,
  Sparkles,
  Shield,
  Image as ImageIcon,
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { useLanguage } from './LanguageProvider';
import { uploadSelfie, updateUserProfile, updateConsent, User } from '../lib/api';

interface SelfieModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User | null;
  onSuccess?: () => void;
  requireProfile?: boolean;
}

export default function SelfieModal({
  isOpen,
  onClose,
  user,
  onSuccess,
  requireProfile = false,
}: SelfieModalProps) {
  const { language } = useLanguage();
  const isId = language === 'id';

  const hasCompleteProfile = Boolean(user?.name?.trim() && user?.phoneNumber?.trim() && user?.email?.trim());
  const [profileReady, setProfileReady] = useState(false);
  const [profileName, setProfileName] = useState(user?.name || '');
  const [profilePhone, setProfilePhone] = useState(user?.phoneNumber || '');
  const [faceConsent, setFaceConsent] = useState(Boolean(user?.hasScannedFace));
  const [savingProfile, setSavingProfile] = useState(false);

  const [mode, setMode] = useState<'camera' | 'upload'>('camera');
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [cameraReady, setCameraReady] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraReady(false);
  };

  const resetCapture = () => {
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setCapturedBlob(null);
    setPreviewUrl(null);
    setError(null);
    setSuccess(false);
    setIsScanning(false);
  };

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      resetCapture();
      return;
    }
    setProfileName(user?.name || '');
    setProfilePhone(user?.phoneNumber || '');
    setFaceConsent(Boolean(user?.hasScannedFace));
    setProfileReady(hasCompleteProfile && !requireProfile);
    setError(null);
    setSuccess(false);
  }, [isOpen, user?.id, user?.name, user?.phoneNumber, user?.hasScannedFace, hasCompleteProfile, requireProfile]);

  useEffect(() => {
    if (!isOpen || !profileReady || mode !== 'camera' || capturedBlob || success) {
      stopCamera();
      return;
    }

    let cancelled = false;
    const startCamera = async () => {
      try {
        setError(null);
        if (!navigator.mediaDevices?.getUserMedia) {
          throw new Error('NO_CAMERA');
        }
        const stream = await navigator.mediaDevices.getUserMedia({
          video: { width: { ideal: 960 }, height: { ideal: 960 }, facingMode: 'user' },
          audio: false,
        });
        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play().catch(() => {});
        }
        setCameraReady(true);
      } catch {
        if (cancelled) return;
        setError(
          isId
            ? 'Kamera tidak dapat diakses. Izinkan kamera browser atau langsung unggah foto wajah dari perangkat.'
            : 'Unable to access camera. Allow browser camera permissions or upload a photo from your device.'
        );
        setMode('upload');
      }
    };

    void startCamera();
    return () => {
      cancelled = true;
      stopCamera();
    };
  }, [isOpen, profileReady, mode, capturedBlob, success, isId]);

  const handleCapture = () => {
    const video = videoRef.current;
    if (!video || !cameraReady) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 720;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Mirror selfie for natural preview
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        if (previewUrl) URL.revokeObjectURL(previewUrl);
        setCapturedBlob(blob);
        setPreviewUrl(URL.createObjectURL(blob));
        setError(null);
        stopCamera();
      },
      'image/jpeg',
      0.94
    );
  };

  const handleFileChange = (file: File | undefined) => {
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setError(isId ? 'Pilih berkas foto berformat JPG, PNG, atau WebP.' : 'Please choose a JPG, PNG, or WebP image.');
      return;
    }
    if (file.size > 15 * 1024 * 1024) {
      setError(isId ? 'Ukuran foto maksimal 15 MB.' : 'Maximum photo size is 15 MB.');
      return;
    }
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setCapturedBlob(file);
    setPreviewUrl(URL.createObjectURL(file));
    setError(null);
  };

  const handleVerifyAndBind = async () => {
    if (!user || !capturedBlob) return;
    if (!faceConsent) {
      setError(
        isId
          ? 'Centang persetujuan pencarian wajah terlebih dahulu sebelum melanjutkan.'
          : 'Please check the face search consent box before continuing.'
      );
      return;
    }

    setIsScanning(true);
    setError(null);

    try {
      await updateConsent('FACE_ENROLLMENT', true);
      await uploadSelfie(user.id, capturedBlob, capturedBlob instanceof File ? capturedBlob.name : 'selfie.jpg');
      setSuccess(true);

      try {
        if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
          confetti({
            particleCount: 70,
            spread: 65,
            origin: { y: 0.6 },
            colors: ['#84254f', '#f7c65b', '#287a6b', '#e98b9d'],
          });
        }
      } catch {}

      setTimeout(() => {
        onSuccess?.();
        onClose();
      }, 1000);
    } catch (err: any) {
      setError(
        err?.message ||
          (isId
            ? 'Wajah belum terdeteksi dengan jelas. Gunakan foto wajah tampak depan dengan pencahayaan cukup.'
            : 'Face could not be detected clearly. Use a front-facing photo with good lighting.')
      );
    } finally {
      setIsScanning(false);
    }
  };

  const handleSaveProfileStep = async (useExistingFace = false) => {
    if (!user) return;
    if (!profileName.trim() || profileName.trim().length < 2) {
      setError(isId ? 'Masukkan nama lengkap minimal 2 karakter.' : 'Enter your full name (min 2 characters).');
      return;
    }
    if (!profilePhone.trim() || !/^[+0-9 ()-]{9,25}$/.test(profilePhone.trim())) {
      setError(isId ? 'Masukkan nomor WhatsApp/telepon yang valid.' : 'Enter a valid WhatsApp/phone number.');
      return;
    }
    if (!faceConsent) {
      setError(isId ? 'Persetujuan pencarian wajah diperlukan.' : 'Face search consent is required.');
      return;
    }

    setSavingProfile(true);
    setError(null);
    try {
      await updateUserProfile({ name: profileName.trim(), phoneNumber: profilePhone.trim() });
      await updateConsent('FACE_ENROLLMENT', true);
      if (useExistingFace && user.hasScannedFace) {
        onSuccess?.();
        onClose();
        return;
      }
      setProfileReady(true);
    } catch (err: any) {
      setError(err?.message || (isId ? 'Gagal menyimpan data diri. Coba lagi.' : 'Could not save details. Please retry.'));
    } finally {
      setSavingProfile(false);
    }
  };

  const handleRetake = () => {
    resetCapture();
  };

  if (!isOpen || !user) return null;

  // STEP 1: Profile & consent check (only when name/WhatsApp incomplete)
  if (!profileReady) {
    return (
      <div
        className="fixed inset-0 z-50 bg-[#17352F]/65 backdrop-blur-sm flex items-center justify-center p-4"
        role="dialog"
        aria-modal="true"
        aria-labelledby="face-profile-title"
      >
        <form
          className="bg-[#FFFAF0] text-[#17352F] rounded-2xl border-2 border-[#4C4033] shadow-[6px_7px_0_rgba(23,53,47,0.28)] max-w-md w-full overflow-hidden max-h-[92vh] overflow-y-auto"
          onSubmit={(e) => {
            e.preventDefault();
            void handleSaveProfileStep(false);
          }}
        >
          <div className="pp-palette-bar" aria-hidden="true" />
          <div className="p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <span className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-[#84254F] mb-1">
                  <Shield className="w-3.5 h-3.5" />
                  {isId ? 'Verifikasi Pencarian Wajah' : 'Face Search Verification'}
                </span>
                <h2 id="face-profile-title" className="font-display text-2xl text-[#17352F] leading-tight">
                  {isId ? 'Lengkapi data diri dulu.' : 'Complete your details.'}
                </h2>
              </div>
              <button
                type="button"
                disabled={savingProfile}
                onClick={onClose}
                aria-label={isId ? 'Tutup' : 'Close'}
                className="cam-icon-button p-1.5 rounded-xl bg-[#F5E8C2] hover:bg-[#EBD9A6] text-[#17352F] transition-colors cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <p className="text-xs text-[#48625A] leading-relaxed">
              {isId
                ? 'Isi nama dan WhatsApp aktif sebelum memindai atau mengunggah foto wajah untuk menemukan dokumentasi acaramu.'
                : 'Enter your name and WhatsApp before capturing or uploading a face photo to find your event moments.'}
            </p>

            <label className="block text-xs font-bold text-[#17352F]">
              {isId ? 'Nama lengkap' : 'Full name'}
              <input
                required
                minLength={2}
                maxLength={100}
                value={profileName}
                onChange={(e) => setProfileName(e.target.value)}
                className="mt-1.5 block w-full h-11 rounded-xl border border-[#17352F]/20 px-3.5 text-sm text-[#17352F] bg-white focus:outline-none focus:border-[#84254F] focus:ring-2 focus:ring-[#84254F]/15"
              />
            </label>

            <label className="block text-xs font-bold text-[#17352F]">
              WhatsApp / {isId ? 'Nomor telepon' : 'Phone'}
              <input
                required
                type="tel"
                pattern="[+0-9 ()-]{9,25}"
                placeholder="0812-3456-7890"
                value={profilePhone}
                onChange={(e) => setProfilePhone(e.target.value)}
                className="mt-1.5 block w-full h-11 rounded-xl border border-[#17352F]/20 px-3.5 text-sm text-[#17352F] bg-white focus:outline-none focus:border-[#84254F] focus:ring-2 focus:ring-[#84254F]/15"
              />
            </label>

            <div className="px-3.5 py-2.5 rounded-xl bg-[#F5E8C2]/65 border border-[#D4C49C] text-xs text-[#48625A]">
              Email: <strong className="text-[#17352F]">{user.email}</strong>
            </div>

            <label className="flex items-start gap-2.5 text-xs text-[#48625A] leading-relaxed cursor-pointer">
              <input
                type="checkbox"
                required
                checked={faceConsent}
                onChange={(e) => setFaceConsent(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded accent-[#84254F]"
              />
              <span>
                {isId
                  ? 'Saya setuju foto wajah saya digunakan untuk mencocokkan foto dokumentasi acara PowerPlay 3.0.'
                  : 'I consent to using my face photo to match event documentation photos.'}{' '}
                <a href="/privacy" target="_blank" rel="noreferrer" className="font-bold text-[#84254F] hover:underline">
                  {isId ? 'Kebijakan privasi' : 'Privacy policy'}
                </a>
              </span>
            </label>

            {error && (
              <p role="alert" className="text-red-700 bg-red-50 border border-red-200 rounded-xl px-3 py-2 text-xs font-semibold">
                {error}
              </p>
            )}

            <div className="flex flex-col sm:flex-row items-stretch sm:items-center justify-end gap-2 pt-1">
              {user.hasScannedFace && (
                <button
                  type="button"
                  disabled={savingProfile}
                  onClick={() => void handleSaveProfileStep(true)}
                  className="px-4 py-2.5 rounded-xl border border-[#174C48] bg-white hover:bg-[#EEF6F4] text-xs font-bold text-[#174C48] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {isId ? 'Pakai Wajah Tersimpan' : 'Use Saved Face'}
                </button>
              )}
              <button
                type="submit"
                disabled={savingProfile}
                className="px-5 py-2.5 rounded-xl bg-[#84254F] hover:bg-[#9B305C] text-white text-xs font-bold shadow-[2px_3px_0_#5B1C39] transition-colors cursor-pointer disabled:opacity-50"
              >
                {savingProfile
                  ? isId
                    ? 'Menyimpan…'
                    : 'Saving…'
                  : isId
                  ? 'Lanjut Pindai / Unggah Foto →'
                  : 'Continue to Capture / Upload →'}
              </button>
            </div>
          </div>
        </form>
      </div>
    );
  }

  // STEP 2: Clean Face Capture (1-tap camera) OR Upload Photo from device
  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#17352F]/70 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="face-capture-title"
    >
      <div className="relative w-full max-w-lg rounded-2xl bg-[#FFFAF0] text-[#17352F] border-2 border-[#4C4033] shadow-[6px_7px_0_rgba(23,53,47,0.3)] overflow-hidden max-h-[92vh] overflow-y-auto">
        <div className="pp-palette-bar" aria-hidden="true" />

        {/* Header */}
        <div className="flex items-start justify-between gap-3 px-6 pt-5 pb-3 border-b border-[#D8C7A2]">
          <div className="flex items-center gap-3">
            <div className="w-9 h-9 rounded-xl bg-[#84254F] text-[#FFF8DD] flex items-center justify-center shrink-0">
              <Sparkles className="w-4 h-4" />
            </div>
            <div>
              <h2 id="face-capture-title" className="font-display text-xl text-[#17352F] leading-tight">
                {isId ? 'Cari Foto Wajah Saya' : 'Find My Event Photos'}
              </h2>
              <p className="text-xs text-[#48625A] mt-0.5">
                {isId
                  ? 'Ambil 1 foto selfie langsung atau unggah foto wajah dari perangkatmu.'
                  : 'Snap 1 quick selfie or upload a clear face photo from your device.'}
              </p>
            </div>
          </div>

          <button
            type="button"
            aria-label={isId ? 'Tutup' : 'Close'}
            onClick={onClose}
            disabled={isScanning}
            className="cam-icon-button p-1.5 rounded-xl bg-[#F5E8C2] hover:bg-[#EBD9A6] text-[#17352F] transition-colors cursor-pointer disabled:opacity-40"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-5 sm:p-6 space-y-4">
          {/* Mode Switcher: Camera Selfie vs Upload Photo */}
          {!capturedBlob && !success && (
            <div className="grid grid-cols-2 gap-1.5 p-1 rounded-xl bg-[#F2E6C8] border border-[#D4C49C]">
              <button
                type="button"
                onClick={() => {
                  setMode('camera');
                  setError(null);
                }}
                className={`py-2.5 px-3 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  mode === 'camera'
                    ? 'bg-[#84254F] text-white shadow-sm'
                    : 'text-[#3B544B] hover:text-[#17352F]'
                }`}
              >
                <Camera className="w-4 h-4" />
                <span>{isId ? 'Kamera Selfie' : 'Camera Selfie'}</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  stopCamera();
                  setMode('upload');
                  setError(null);
                }}
                className={`py-2.5 px-3 text-xs font-bold rounded-lg transition-all flex items-center justify-center gap-2 cursor-pointer ${
                  mode === 'upload'
                    ? 'bg-[#84254F] text-white shadow-sm'
                    : 'text-[#3B544B] hover:text-[#17352F]'
                }`}
              >
                <Upload className="w-4 h-4" />
                <span>{isId ? 'Unggah Foto' : 'Upload Photo'}</span>
              </button>
            </div>
          )}

          {/* Error Banner */}
          {error && (
            <div className="p-3 rounded-xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-start gap-2">
              <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
              <span className="font-medium leading-relaxed">{error}</span>
            </div>
          )}

          {/* Capture / Upload Viewport */}
          <div className="relative aspect-[4/3] max-h-[300px] w-full mx-auto rounded-2xl overflow-hidden border-2 border-[#D4C49C] bg-[#162724] flex items-center justify-center">
            {success ? (
              <div className="text-center p-6 text-[#FFF8DD]">
                <div className="w-16 h-16 rounded-full bg-emerald-500/20 text-emerald-300 flex items-center justify-center mx-auto mb-3 border border-emerald-400/40">
                  <CheckCircle2 className="w-9 h-9" />
                </div>
                <h3 className="text-base font-bold mb-1">
                  {isId ? 'Wajah Berhasil Dikenali!' : 'Face Matched & Saved!'}
                </h3>
                <p className="text-xs text-[#E7DFC5]">
                  {isId ? 'Membuka foto-foto acaramu sekarang…' : 'Loading your matched event photos…'}
                </p>
              </div>
            ) : capturedBlob && previewUrl ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={previewUrl} alt="Pratinjau wajah" className="w-full h-full object-cover" />
                {isScanning && (
                  <div className="absolute inset-0 bg-[#17352F]/70 backdrop-blur-[2px] flex flex-col items-center justify-center text-[#FFF8DD]">
                    <RefreshCw className="w-8 h-8 animate-spin text-[#F7C65B] mb-2.5" />
                    <span className="text-xs font-bold tracking-wide">
                      {isId ? 'Mencocokkan wajah dengan galeri…' : 'Matching your face…'}
                    </span>
                  </div>
                )}
              </>
            ) : mode === 'camera' ? (
              <>
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover scale-x-[-1]"
                />
                {/* Soft Face Framing Guide */}
                <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                  <div className="w-40 h-52 border-2 border-dashed border-[#F7C65B]/85 rounded-[50%] shadow-[0_0_0_999px_rgba(14,28,25,0.32)]" />
                </div>
                <span className="absolute bottom-2.5 left-1/2 -translate-x-1/2 px-3 py-1 rounded-full bg-[#17352F]/80 text-[#FFE89A] text-[11px] font-semibold whitespace-nowrap pointer-events-none">
                  {cameraReady
                    ? isId
                      ? 'Posisikan wajah di dalam bingkai'
                      : 'Align your face inside the oval'
                    : isId
                    ? 'Membuka kamera…'
                    : 'Opening camera…'}
                </span>
              </>
            ) : (
              <div
                role="button"
                tabIndex={0}
                onClick={() => fileInputRef.current?.click()}
                onKeyDown={(e) => {
                  if (e.key === 'Enter' || e.key === ' ') {
                    e.preventDefault();
                    fileInputRef.current?.click();
                  }
                }}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  handleFileChange(e.dataTransfer.files?.[0]);
                }}
                className="w-full h-full flex flex-col items-center justify-center cursor-pointer p-6 bg-[#FAF3E0] hover:bg-[#F5E8C2]/70 transition-colors text-center"
              >
                <div className="w-12 h-12 rounded-xl bg-[#84254F]/12 text-[#84254F] flex items-center justify-center mb-3">
                  <ImageIcon className="w-6 h-6" />
                </div>
                <p className="text-sm font-bold text-[#17352F]">
                  {isId ? 'Klik atau seret foto wajah ke sini' : 'Click or drag a clear face photo here'}
                </p>
                <p className="text-xs text-[#48625A] mt-1 max-w-xs">
                  {isId
                    ? 'Gunakan foto 1 wajah tampak depan yang terang (JPG, PNG, WebP · maks. 15 MB).'
                    : 'Use a bright, front-facing photo of your face (JPG, PNG, WebP · max 15 MB).'}
                </p>
                <span className="mt-3 px-3.5 py-1.5 rounded-lg bg-[#174C48] text-white text-xs font-bold">
                  {isId ? 'Pilih dari Galeri / Komputer' : 'Choose from Device'}
                </span>
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  onChange={(e) => handleFileChange(e.target.files?.[0])}
                  className="hidden"
                />
              </div>
            )}
          </div>

          {/* Consent checkbox when user jumped directly to Step 2 */}
          {capturedBlob && !success && (
            <label className="flex items-start gap-2.5 p-3 rounded-xl bg-[#F5E8C2]/65 border border-[#D4C49C] text-xs text-[#3D564E] cursor-pointer">
              <input
                type="checkbox"
                checked={faceConsent}
                onChange={(e) => setFaceConsent(e.target.checked)}
                className="mt-0.5 w-4 h-4 rounded accent-[#84254F] shrink-0"
              />
              <span>
                {isId
                  ? 'Saya setuju foto ini dipakai untuk mencocokkan wajah saya di galeri acara PowerPlay 3.0.'
                  : 'I consent to using this photo to match my face in the PowerPlay 3.0 event gallery.'}
              </span>
            </label>
          )}

          {/* Action Buttons */}
          {!success && (
            <div className="flex items-center gap-2.5 pt-1">
              {capturedBlob ? (
                <>
                  <button
                    type="button"
                    onClick={handleRetake}
                    disabled={isScanning}
                    className="flex-1 py-3 px-4 rounded-xl border border-[#4C4033]/30 bg-white hover:bg-[#F5E8C2] text-[#17352F] font-bold text-xs flex items-center justify-center gap-1.5 transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <RefreshCw className="w-3.5 h-3.5" />
                    <span>{isId ? 'Ganti / Ulangi' : 'Retake'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleVerifyAndBind()}
                    disabled={isScanning}
                    className="flex-[2] py-3 px-4 rounded-xl bg-[#84254F] hover:bg-[#9B305C] text-white font-bold text-xs flex items-center justify-center gap-2 shadow-[2px_3px_0_#5B1C39] transition-colors cursor-pointer disabled:opacity-50"
                  >
                    <Sparkles className="w-4 h-4" />
                    <span>
                      {isScanning
                        ? isId
                          ? 'Memindai wajah…'
                          : 'Scanning face…'
                        : isId
                        ? 'Cari Foto Wajah Saya'
                        : 'Find My Photos'}
                    </span>
                  </button>
                </>
              ) : mode === 'camera' ? (
                <button
                  type="button"
                  onClick={handleCapture}
                  disabled={!cameraReady}
                  className="w-full py-3 px-4 rounded-xl bg-[#84254F] hover:bg-[#9B305C] disabled:bg-[#DFD2B7] disabled:text-[#7A6D5A] text-white font-bold text-sm flex items-center justify-center gap-2 shadow-[2px_3px_0_#5B1C39] disabled:shadow-none transition-colors cursor-pointer"
                >
                  <Camera className="w-4 h-4" />
                  <span>{isId ? 'Ambil Foto Wajah Sekarang' : 'Capture Face Photo'}</span>
                </button>
              ) : null}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
