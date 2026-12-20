'use client';

import React, { useState, useRef, useEffect } from 'react';
import {
  X, Camera, Upload, Sparkles, AlertCircle, CheckCircle2,
  RefreshCw, ArrowRight, ShieldCheck
} from 'lucide-react';
import { User, uploadSelfie, bindFacePersona } from '../lib/api';
import { useLanguage } from './LanguageProvider';

interface QuickFaceScanModalProps {
  isOpen: boolean;
  onClose: () => void;
  user: User;
  onSuccess: (updatedUser: User) => void;
  onOpenFullBooth?: () => void;
}

export default function QuickFaceScanModal({
  isOpen,
  onClose,
  user,
  onSuccess,
  onOpenFullBooth,
}: QuickFaceScanModalProps) {
  const { t } = useLanguage();
  const [activeTab, setActiveTab] = useState<'upload' | 'camera' | 'demo'>('upload');
  const [isProcessing, setIsProcessing] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [successMessage, setSuccessMessage] = useState<string | null>(null);

  // File Upload State
  const [selectedFile, setSelectedFile] = useState<File | null>(null);
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Camera State
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [countdown, setCountdown] = useState<number | null>(null);

  useEffect(() => {
    if (!isOpen) {
      stopCamera();
      resetState();
    }
  }, [isOpen]);

  useEffect(() => {
    if (isOpen && activeTab === 'camera') {
      startCamera();
    } else {
      stopCamera();
    }
  }, [isOpen, activeTab]);

  const resetState = () => {
    setSelectedFile(null);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(null);
    setIsProcessing(false);
    setErrorMessage(null);
    setSuccessMessage(null);
    setCountdown(null);
  };

  const startCamera = async () => {
    try {
      setErrorMessage(null);
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { width: { ideal: 1280 }, height: { ideal: 720 }, facingMode: 'user' },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setCameraActive(true);
    } catch (err: any) {
      console.warn('Camera access error:', err);
      setErrorMessage(t('Could not access camera. Please check browser permissions or upload a photo.'));
      setCameraActive(false);
    }
  };

  const stopCamera = () => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    if (!file.type.startsWith('image/')) {
      setErrorMessage(t('Please select an image file (JPG, PNG, WebP).'));
      return;
    }
    setSelectedFile(file);
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    setPreviewUrl(URL.createObjectURL(file));
    setErrorMessage(null);
  };

  const handleUploadSubmit = async () => {
    if (!selectedFile) return;
    setIsProcessing(true);
    setErrorMessage(null);

    try {
      const res = await uploadSelfie(user.id, selectedFile);
      setSuccessMessage(t('Face successfully linked to your account!'));
      const updatedUser: User = {
        ...user,
        hasScannedFace: true,
        avatarUrl: res.user?.avatarUrl || `/api/user/${user.id}/avatar?t=${Date.now()}`,
      };
      setTimeout(() => {
        onSuccess(updatedUser);
        onClose();
      }, 700);
    } catch (err: any) {
      setErrorMessage(err.message || t('Failed to process photo. Please make sure your face is clearly visible.'));
      setIsProcessing(false);
    }
  };

  const triggerSnap = () => {
    if (!videoRef.current || isProcessing) return;
    setCountdown(3);
    const interval = setInterval(() => {
      setCountdown((prev) => {
        if (prev === null || prev <= 1) {
          clearInterval(interval);
          captureCameraFrame();
          return null;
        }
        return prev - 1;
      });
    }, 1000);
  };

  const captureCameraFrame = async () => {
    if (!videoRef.current) return;
    setIsProcessing(true);
    setErrorMessage(null);

    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 640;
    canvas.height = video.videoHeight || 480;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(async (blob) => {
      if (!blob) {
        setIsProcessing(false);
        return;
      }

      try {
        const res = await uploadSelfie(user.id, blob, 'webcam-selfie.jpg');
        setSuccessMessage(t('Face successfully linked to your account!'));
        const updatedUser: User = {
          ...user,
          hasScannedFace: true,
          avatarUrl: res.user?.avatarUrl || `/api/user/${user.id}/avatar?t=${Date.now()}`,
        };
        setTimeout(() => {
          onSuccess(updatedUser);
          onClose();
        }, 700);
      } catch (err: any) {
        setErrorMessage(err.message || t('Face verification failed. Please ensure proper lighting.'));
        setIsProcessing(false);
      }
    }, 'image/jpeg', 0.92);
  };

  const handleSelectDemoPersona = async (mediaId: number, label: string) => {
    setIsProcessing(true);
    setErrorMessage(null);

    try {
      const updated = await bindFacePersona(user.id, { mediaId });
      setSuccessMessage(`${t('Linked')} ${label}!`);
      setTimeout(() => {
        onSuccess(updated);
        onClose();
      }, 700);
    } catch (err: any) {
      setErrorMessage(err.message || t('Failed to select sample attendee'));
      setIsProcessing(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-ink/70 backdrop-blur-xs animate-in fade-in duration-200">
      <div className="relative w-full max-w-lg bg-paper-pure rounded-xs border border-divider shadow-modal overflow-hidden flex flex-col">
        {/* Modal Header */}
        <div className="flex items-center justify-between p-4 border-b border-divider bg-paper">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-xs bg-ink text-paper flex items-center justify-center">
              <Camera className="w-3.5 h-3.5 text-vermilion" />
            </div>
            <div>
              <h3 className="font-bold text-sm text-ink">{t('Find Your Event Photos')}</h3>
              <p className="text-[11px] text-ink-muted">
                {t('Upload or snap a quick selfie once to find all your moments')}
              </p>
            </div>
          </div>
          <button type="button" aria-label={t('Close')}
            onClick={onClose}
            className="cam-icon-button p-1 rounded-xs text-ink-muted hover:text-ink hover:bg-paper transition-colors"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Switcher */}
        <div className="flex border-b border-divider bg-paper/50 p-1 gap-1">
          <button
            onClick={() => setActiveTab('upload')}
            className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-xs text-xs font-bold transition-all ${
              activeTab === 'upload'
                ? 'bg-ink text-paper shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Upload className="w-3.5 h-3.5" />
            <span>{t('Upload Photo')}</span>
          </button>

          <button
            onClick={() => setActiveTab('camera')}
            className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-xs text-xs font-bold transition-all ${
              activeTab === 'camera'
                ? 'bg-ink text-paper shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Camera className="w-3.5 h-3.5" />
            <span>{t('Camera Selfie')}</span>
          </button>

          <button
            onClick={() => setActiveTab('demo')}
            className={`flex-1 flex items-center justify-center gap-2 py-2 rounded-xs text-xs font-bold transition-all ${
              activeTab === 'demo'
                ? 'bg-vermilion text-white shadow-xs'
                : 'text-ink-muted hover:text-ink'
            }`}
          >
            <Sparkles className="w-3.5 h-3.5" />
            <span>{t('Try Sample Guest')}</span>
          </button>
        </div>

        {/* Modal Body */}
        <div className="p-6">
          {errorMessage && (
            <div className="mb-4 p-3 rounded-xs bg-vermilion-light border border-vermilion-border flex items-start gap-2.5 text-xs text-vermilion">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{errorMessage}</span>
            </div>
          )}

          {successMessage && (
            <div className="mb-4 p-3 rounded-xs bg-emerald-50 border border-emerald-200 flex items-center gap-2 text-xs text-emerald-800">
              <CheckCircle2 className="w-4 h-4 text-emerald-600" />
              <span className="font-bold">{successMessage}</span>
            </div>
          )}

          {/* TAB 1: UPLOAD PHOTO */}
          {activeTab === 'upload' && (
            <div>
              <div
                onClick={() => fileInputRef.current?.click()}
                className={`border-2 border-dashed rounded-xs p-6 text-center cursor-pointer transition-colors ${
                  previewUrl
                    ? 'border-divider bg-paper/30'
                    : 'border-divider hover:border-vermilion bg-paper/50'
                }`}
              >
                <input
                  ref={fileInputRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={handleFileChange}
                />

                {previewUrl ? (
                  <div className="flex flex-col items-center">
                    <img
                      src={previewUrl}
                      alt="Selected preview"
                      className="w-32 h-32 rounded-xs object-cover border border-divider shadow-photo mb-3"
                    />
                    <span className="text-xs font-bold text-ink mb-1">{selectedFile?.name}</span>
                    <span className="text-[11px] text-vermilion font-bold uppercase tracking-wider">
                      {t('Click to choose another photo')}
                    </span>
                  </div>
                ) : (
                  <div className="py-4 flex flex-col items-center">
                    <div className="w-12 h-12 rounded-xs bg-paper border border-divider flex items-center justify-center text-vermilion mb-3 shadow-xs">
                      <Upload className="w-6 h-6" />
                    </div>
                    <span className="text-sm font-bold text-ink mb-1">
                      {t('Select or drop your photo')}
                    </span>
                    <p className="text-xs text-ink-muted max-w-xs mb-3">
                      {t('Use a clear, front-facing photo or selfie. JPG or PNG up to 15MB.')}
                    </p>
                    <span className="px-3 py-1.5 rounded-xs bg-ink text-paper text-xs font-bold uppercase tracking-wider">
                      {t('Browse Computer / Phone')}
                    </span>
                  </div>
                )}
              </div>

              {previewUrl && (
                <button
                  onClick={handleUploadSubmit}
                  disabled={isProcessing}
                  className="btn-vermilion w-full mt-5 py-3 text-xs uppercase tracking-wider font-bold flex items-center justify-center gap-2"
                >
                  {isProcessing ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>{t('Searching for your photos…')}</span>
                    </>
                  ) : (
                    <>
                      <ShieldCheck className="w-4 h-4" />
                      <span>{t('Use Photo & Find Matches')}</span>
                    </>
                  )}
                </button>
              )}
            </div>
          )}

          {/* TAB 2: LIVE WEBCAM SELFIE */}
          {activeTab === 'camera' && (
            <div className="flex flex-col items-center">
              <div className="relative aspect-4/3 w-full bg-ink rounded-xs overflow-hidden border border-divider">
                <video
                  ref={videoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover -scale-x-100"
                />

                {countdown !== null && (
                  <div className="absolute inset-0 flex items-center justify-center bg-ink/50 backdrop-blur-xs">
                    <span className="font-mono text-7xl font-bold text-white animate-bounce">
                      {countdown}
                    </span>
                  </div>
                )}

                <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between pointer-events-none">
                  <span className="px-2 py-0.5 rounded-xs bg-ink/80 text-white font-mono text-[9px] border border-white/10">
                    LIVE CAMERA
                  </span>
                  <span className="px-2 py-0.5 rounded-xs bg-ink/80 text-white font-mono text-[9px] border border-white/10">
                    HD
                  </span>
                </div>
              </div>

              <div className="mt-4 flex items-center gap-3 w-full">
                <button
                  onClick={triggerSnap}
                  disabled={!cameraActive || isProcessing || countdown !== null}
                  className="btn-vermilion flex-1 py-3 text-xs uppercase tracking-wider font-bold flex items-center justify-center gap-2"
                >
                  {isProcessing ? (
                    <>
                      <RefreshCw className="w-4 h-4 animate-spin" />
                      <span>{t('Saving photo…')}</span>
                    </>
                  ) : (
                    <>
                      <Camera className="w-4 h-4" />
                      <span>{t('Take Selfie Photo (3s timer)')}</span>
                    </>
                  )}
                </button>
              </div>

              {onOpenFullBooth && (
                <button
                  onClick={() => {
                    onClose();
                    onOpenFullBooth();
                  }}
                  className="mt-3 text-xs text-ink-muted hover:text-ink font-bold transition-colors"
                >
                  {t('Or open Korean 4-Cut Photo Booth Studio →')}
                </button>
              )}
            </div>
          )}

          {/* TAB 3: DEMO PERSONAS FOR INSTANT TESTING */}
          {activeTab === 'demo' && (
            <div>
              <div className="p-3 mb-4 rounded-xs bg-paper border border-divider text-xs text-ink-mid">
                <p className="font-bold text-ink mb-1">{t('Instant Face Matching Simulation')}</p>
                <p className="text-[11px] text-ink-muted leading-relaxed">
                  {t(
                    'Want to see how it works right away? Choose one of the sample guests below to see their verified photos in the gallery.'
                  )}
                </p>
              </div>

              <div className="space-y-2">
                {[
                  {
                    mediaId: 5,
                    title: t('Sample Guest 1 (Appears in 2 Photos)'),
                    desc: t('Found in stage and group photos'),
                    tag: '99% MATCH',
                  },
                  {
                    mediaId: 6,
                    title: t('Sample Guest 2'),
                    desc: t('Found in group celebration photo'),
                    tag: '95% MATCH',
                  },
                  {
                    mediaId: 1,
                    title: t('Sample Guest 3'),
                    desc: t('Found in event crowd photo'),
                    tag: '90% MATCH',
                  },
                ].map((persona) => (
                  <button
                    key={persona.mediaId}
                    onClick={() => handleSelectDemoPersona(persona.mediaId, persona.title)}
                    disabled={isProcessing}
                    className="w-full text-left p-3 rounded-xs border border-divider hover:border-ink bg-paper-pure hover:bg-paper transition-all flex items-center justify-between group"
                  >
                    <div>
                      <div className="flex items-center gap-2">
                        <span className="font-bold text-xs text-ink group-hover:text-vermilion transition-colors">
                          {persona.title}
                        </span>
                        <span className="px-1.5 py-0.2 rounded-xs bg-emerald-100 text-emerald-800 font-mono text-[9px] font-bold">
                          {persona.tag}
                        </span>
                      </div>
                      <p className="text-[11px] text-ink-muted mt-0.5">{persona.desc}</p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-ink-muted group-hover:text-ink shrink-0 ml-3" />
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
