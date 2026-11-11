'use client';

import { useLanguage } from './LanguageProvider';

import React, { useState, useRef, useEffect } from 'react';
import { X, Camera, Upload, AlertCircle, CheckCircle2, RefreshCw, Sparkles, Shield } from 'lucide-react';
import confetti from 'canvas-confetti';
import { uploadSelfie, updateUserProfile, updateConsent, User } from '../lib/api';

interface SelfieModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User;
  onSuccess: () => void;
}

export default function SelfieModal({ isOpen, onClose, user, onSuccess }: SelfieModalProps) {
  const { t, language } = useLanguage();
  const [profileReady, setProfileReady] = useState(false);
  const [profileName, setProfileName] = useState(user.name || '');
  const [profilePhone, setProfilePhone] = useState(user.phoneNumber || '');
  const [faceConsent, setFaceConsent] = useState(false);
  const [savingProfile, setSavingProfile] = useState(false);
  const [mode, setMode] = useState<'camera' | 'upload'>('camera');
  const [isScanning, setIsScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [success, setSuccess] = useState(false);
  const [capturedBlob, setCapturedBlob] = useState<Blob | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Initialize camera when in camera mode
  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      resetState();
      return;
    }

    if (profileReady && mode === 'camera' && !capturedBlob) {
      startCamera();
    }

    return () => {
      stopCamera();
    };
  }, [isOpen, mode, capturedBlob, profileReady]);

  const startCamera = async () => {
    try {
      setError(null);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 720 }, height: { ideal: 720 }, facingMode: 'user' },
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err: any) {
      console.warn('Camera access error:', err);
      setError('Unable to access camera. Please allow camera permissions or upload a selfie file.');
      setMode('upload');
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  const resetState = () => {
    setCapturedBlob(null);
    setPreviewUrl(null);
    setError(null);
    setSuccess(false);
    setIsScanning(false);
  };

  const handleCapture = () => {
    if (!videoRef.current) return;
    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 640;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    // Mirror image for natural selfie feel
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob((blob) => {
      if (blob) {
        setCapturedBlob(blob);
        setPreviewUrl(URL.createObjectURL(blob));
        stopCamera();
      }
    }, 'image/jpeg', 0.95);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      setCapturedBlob(file);
      setPreviewUrl(URL.createObjectURL(file));
      setError(null);
    }
  };

  const handleVerifyAndBind = async () => {
    if (!capturedBlob) return;

    setIsScanning(true);
    setError(null);

    try {
      const res = await uploadSelfie(user.id, capturedBlob);
      setSuccess(true);

      // Trigger Confetti Celebration!
      try {
        if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) confetti({
          particleCount: 100,
          spread: 70,
          origin: { y: 0.6 },
          colors: ['#6366f1', '#a855f7', '#10b981', '#38bdf8'],
        });
      } catch (e) {}

      setTimeout(() => {
        onSuccess();
        onClose();
      }, 1800);
    } catch (err: any) {
      setError(err.message || 'Face binding failed. Please retry.');
    } finally {
      setIsScanning(false);
    }
  };

  const handleRetake = () => {
    resetState();
    if (mode === 'camera') {
      startCamera();
    }
  };

  if (!isOpen) return null;

  if (!profileReady) return (
    <div className="fixed inset-0 z-50 bg-black/70 flex items-center justify-center p-4" role="dialog" aria-modal="true" aria-labelledby="face-profile-title">
      <form className="bg-[#fff5d8] text-[#233958] rounded-xl p-6 max-w-md w-full space-y-4" onSubmit={async e => {
        e.preventDefault(); setSavingProfile(true); setError(null);
        try {
          if (!faceConsent) throw new Error(language === 'id' ? 'Persetujuan pencarian wajah diperlukan.' : 'Face search consent is required.');
          await updateUserProfile({ name: profileName.trim(), phoneNumber: profilePhone.trim() });
          await updateConsent('FACE_ENROLLMENT', true);
          setProfileReady(true);
        } catch (err) { setError(err instanceof Error ? err.message : 'Please try again.'); }
        finally { setSavingProfile(false); }
      }}>
        <h2 id="face-profile-title" className="text-xl font-bold">{language === 'id' ? 'Kenalan dulu, yuk.' : 'Tell us about yourself.'}</h2>
        <p className="text-sm">{language === 'id' ? 'Lengkapi data diri sebelum mencari foto acara dengan wajah. Selfie dipakai untuk menemukan foto yang mirip; hasilnya perlu Anda periksa.' : 'Complete your details before searching event photos with your face. A selfie finds similar photos; please check the results.'}</p>
        <label className="block text-sm">{language === 'id' ? 'Nama lengkap' : 'Full name'}<input required minLength={2} maxLength={100} value={profileName} onChange={e => setProfileName(e.target.value)} className="block w-full border rounded p-2 bg-white" /></label>
        <label className="block text-sm">WhatsApp / {language === 'id' ? 'Nomor telepon' : 'Phone'}<input required type="tel" pattern="[+0-9 ()-]{9,25}" value={profilePhone} onChange={e => setProfilePhone(e.target.value)} className="block w-full border rounded p-2 bg-white" /></label>
        <p className="text-sm">Email: {user.email}</p>
        <label className="flex gap-2 text-sm"><input type="checkbox" required checked={faceConsent} onChange={e => setFaceConsent(e.target.checked)} />{language === 'id' ? 'Saya setuju selfie saya digunakan untuk pencarian wajah. Persetujuan dapat dicabut melalui pusat privasi.' : 'I consent to using my selfie for face search. I can withdraw consent in the privacy centre.'}</label>
        <a href="/privacy" target="_blank" rel="noreferrer" className="underline text-sm">{language === 'id' ? 'Kebijakan privasi' : 'Privacy policy'}</a>
        {error && <p role="alert" className="text-red-700 text-sm">{error}</p>}
        <div className="flex justify-between"><button type="button" disabled={savingProfile} onClick={onClose}>{language === 'id' ? 'Batal' : 'Cancel'}</button><button disabled={savingProfile} className="bg-[#233958] text-white rounded px-4 py-2">{savingProfile ? '…' : language === 'id' ? 'Lanjut ke selfie' : 'Continue to selfie'}</button></div>
      </form>
    </div>
  );

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-md animate-in fade-in">
      <div className="relative w-full max-w-lg rounded-2xl glass p-6 border border-white/10 shadow-2xl overflow-hidden">
        {/* Glow ambient background */}
        <div className="absolute -top-24 -left-24 w-60 h-60 bg-indigo-500/15 rounded-full blur-3xl pointer-events-none" />
        <div className="absolute -bottom-24 -right-24 w-60 h-60 bg-purple-500/15 rounded-full blur-3xl pointer-events-none" />

        <button
          onClick={onClose}
          disabled={isScanning}
          className="absolute top-4 right-4 text-gray-400 hover:text-white p-1 rounded-lg hover:bg-white/5 transition-colors disabled:opacity-30"
        >
          <X className="w-5 h-5" />
        </button>

        <div className="flex items-center gap-2.5 mb-1.5">
          <div className="w-8 h-8 rounded-lg bg-indigo-500/20 text-indigo-400 flex items-center justify-center">
            <Camera className="w-4 h-4" />
          </div>
          <h2 className="text-lg font-semibold text-white">{t("Find your event photos")}</h2>
        </div>
        <p className="text-xs text-gray-400 mb-4">
          {t("Use a clear selfie to find event photos you may appear in.")}</p>

        {/* Mode selector */}
        {!capturedBlob && !success && (
          <div className="flex rounded-xl bg-white/5 p-1 mb-4 border border-white/5">
            <button
              onClick={() => {
                setMode('camera');
                setError(null);
              }}
              className={`flex-1 py-1.5 text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 ${
                mode === 'camera' ? 'bg-indigo-600 text-white shadow' : 'text-gray-400 hover:text-white'
              }`}
            >
              <Camera className="w-3.5 h-3.5" />
              {t("Live Webcam")}</button>
            <button
              onClick={() => {
                stopCamera();
                setMode('upload');
                setError(null);
              }}
              className={`flex-1 py-1.5 text-xs font-medium rounded-lg transition-colors flex items-center justify-center gap-1.5 ${
                mode === 'upload' ? 'bg-indigo-600 text-white shadow' : 'text-gray-400 hover:text-white'
              }`}
            >
              <Upload className="w-3.5 h-3.5" />
              {t("Upload Image")}</button>
          </div>
        )}

        {/* Feedback Alert */}
        {error && (
          <div className="mb-4 p-3 rounded-xl bg-rose-500/10 border border-rose-500/20 text-rose-300 text-xs flex items-start gap-2 animate-in fade-in">
            <AlertCircle className="w-4 h-4 text-rose-400 shrink-0 mt-0.5" />
            <div>
              <p className="font-semibold mb-0.5">{t("Face Scan Notice")}</p>
              <p>{t(error)}</p>
            </div>
          </div>
        )}

        {/* Viewport Frame */}
        <div className="relative aspect-square max-h-[320px] mx-auto rounded-2xl overflow-hidden border border-white/10 bg-black/50 flex items-center justify-center">
          {success ? (
            <div className="text-center p-6 animate-in zoom-in-95">
              <div className="w-16 h-16 rounded-full bg-emerald-500/20 text-emerald-400 flex items-center justify-center mx-auto mb-3 border border-emerald-500/30">
                <CheckCircle2 className="w-10 h-10" />
              </div>
              <h3 className="text-base font-bold text-white mb-1">{t("Face Linked Successfully!")}</h3>
              <p className="text-xs text-emerald-300/80">{t("Unlocking your personalized event gallery...")}</p>
            </div>
          ) : capturedBlob && previewUrl ? (
            <>
              <img src={previewUrl} alt="Selfie preview" className="w-full h-full object-cover" />
              {isScanning && (
                <div className="absolute inset-0 bg-indigo-950/40 backdrop-blur-[2px] flex flex-col items-center justify-center">
                  <div className="relative w-24 h-24">
                    <div className="absolute inset-0 rounded-full border-2 border-indigo-400 border-t-transparent animate-spin" />
                    <div className="absolute inset-3 rounded-full border-2 border-purple-400 border-b-transparent animate-spin animate-reverse" />
                    <Sparkles className="w-8 h-8 text-indigo-300 absolute inset-0 m-auto animate-pulse" />
                  </div>
                  <span className="text-xs font-semibold text-white mt-3 tracking-wide">
                    {t("Finding your photos...")}</span>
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
              {/* Face Guide Oval */}
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <div className="w-48 h-64 border-2 border-dashed border-indigo-400/50 rounded-[50%] animate-pulse" />
              </div>
            </>
          ) : (
            <div
              onClick={() => fileInputRef.current?.click()}
              className="w-full h-full flex flex-col items-center justify-center cursor-pointer p-6 hover:bg-white/5 transition-colors border-2 border-dashed border-white/10 rounded-2xl"
            >
              <Upload className="w-10 h-10 text-gray-500 mb-2" />
              <p className="text-xs font-medium text-gray-300">{t("Click to select a clear selfie")}</p>
              <p className="text-[11px] text-gray-500 mt-1">{t("Single face, well-lit, JPEG/PNG/WebP")}</p>
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                onChange={handleFileChange}
                className="hidden"
              />
            </div>
          )}
        </div>

        {/* Action Controls */}
        <div className="mt-5 flex items-center gap-3">
          {success ? null : capturedBlob ? (
            <>
              <button
                type="button"
                onClick={handleRetake}
                disabled={isScanning}
                className="flex-1 py-2.5 px-3 rounded-xl bg-white/5 hover:bg-white/10 text-gray-300 font-medium text-xs flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                {t("Retake")}</button>
              <button
                type="button"
                onClick={handleVerifyAndBind}
                disabled={isScanning}
                className="flex-[2] py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/25 transition-all disabled:opacity-50"
              >
                <Shield className="w-4 h-4" />
                {isScanning ? t('Verifying...') : t('Confirm & Bind Face')}
              </button>
            </>
          ) : mode === 'camera' ? (
            <button
              type="button"
              onClick={handleCapture}
              className="w-full py-2.5 px-4 rounded-xl bg-indigo-600 hover:bg-indigo-500 text-white font-medium text-xs flex items-center justify-center gap-2 shadow-lg shadow-indigo-600/25 transition-all"
            >
              <Camera className="w-4 h-4" />
              {t("Capture Photo")}</button>
          ) : null}
        </div>
      </div>
    </div>
  );
}
