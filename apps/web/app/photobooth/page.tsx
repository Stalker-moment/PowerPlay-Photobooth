'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useLanguage } from '../../components/LanguageProvider';
import LanguageSwitcher from '../../components/LanguageSwitcher';
import { useRouter } from 'next/navigation';
import {
  Camera, Clock, ArrowRight, ArrowLeft, ShieldCheck, Check,
  Palette, Sliders, Type, RotateCw, Play, QrCode, Copy, Printer,
  Settings, Lock, RefreshCw, AlertCircle, X, Layers, Film, Sparkles,
  Volume2, VolumeX, Maximize, Minimize, ZoomIn
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { boothSound } from '../../lib/photobooth/soundEffects';

import {
  startBoothSession,
  reserveBoothClaim,
  finalizeBoothSession,
  getBoothSettings,
  recordPrintJob,
  BoothSettingsData,
  BoothFinalizeResponse
} from '../../lib/api';
import {
  enqueueUploadJob,
  getQueueStatus,
  subscribeQueueStatus,
  BoothUploadQueueStatus,
} from '../../lib/photobooth/boothUploadQueue';
import {
  BOOTH_STYLES,
  BOOTH_LAYOUTS,
  PHOTOBOOTH_FILTERS,
  PhotoboothFilter,
  BoothStyleId,
  BoothLayout,
  getBoothLayout,
  getBoothStyle,
  DEFAULT_POSE_GUIDANCE,
  resolveFilterCss,
} from '../../lib/photobooth/designs';
import {
  saveActiveSession,
  loadActiveSession,
  clearActiveSession,
  StoredBoothSession,
} from '../../lib/photobooth/boothStorage';
import { renderPhotoStrip } from '../../lib/photobooth/render';
import {
  recordLivePhotoTake,
  cleanupLivePhotoTakes,
  createLiveTakeFromStill,
  createFilteredVideoFromFrames,
  blobToDataUrl,
  LivePhotoTake,
} from '../../lib/photobooth/livePhotoRecorder';
import {
  renderAnimatedStripGif,
  renderAnimatedStripVideo,
  createAnimatedStripPlayer,
  AnimatedFrameSlot,
} from '../../lib/photobooth/animatedFrameRenderer';
import LocalQRCode from '../../components/LocalQRCode';
import AdminBoothDrawer from '../../components/AdminBoothDrawer';
import BoothCancelDialog from '../../components/BoothCancelDialog';

async function applyFilterToImageDataUrl(dataUrl: string, filterId: string): Promise<string> {
  const css = resolveFilterCss(filterId);
  if (!css || css === 'none') return dataUrl;
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      const canvas = document.createElement('canvas');
      canvas.width = img.naturalWidth || img.width;
      canvas.height = img.naturalHeight || img.height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return resolve(dataUrl);
      ctx.filter = css;
      ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
      ctx.filter = 'none';
      resolve(canvas.toDataURL('image/jpeg', 0.96));
    };
    img.onerror = () => resolve(dataUrl);
    img.src = dataUrl;
  });
}

export default function DedicatedPhotoboothPage() {
  const router = useRouter();
  const { language } = useLanguage();

  const isClientOnlyMode = process.env.NEXT_PUBLIC_STANDALONE_CLIENT === 'true';
  if (isClientOnlyMode) {
    return (
      <div className="min-h-screen bg-[#FFF5DC] flex flex-col items-center justify-center p-6 text-center text-[#233958]">
        <div className="max-w-md w-full bg-white rounded-3xl border-3 border-[#233958] p-8 shadow-[6px_6px_0_#233958]">
          <div className="w-16 h-16 rounded-2xl bg-[#FFCF36] border-2 border-[#233958] text-[#233958] flex items-center justify-center mx-auto mb-4 shadow-[3px_3px_0_#233958] text-2xl font-black">
            📸
          </div>
          <span className="inline-block px-3 py-1 rounded-full text-[10px] font-mono font-black bg-[#233958] text-[#FFCF36] uppercase tracking-wider mb-2">
            STAND PHOTOBOOTH OFFLINE
          </span>
          <h2 className="text-lg font-black text-[#233958] tracking-tight">
            Terminal Bilik Foto Beroperasi di Stand Fisik
          </h2>
          <p className="text-xs font-bold text-[#233958]/70 mt-2 leading-relaxed">
            Halaman ini khusus untuk layar interaktif stand bilik foto. Untuk melihat hasil foto acara dan klaim photobooth, silakan kunjungi Galeri Acara atau pindai kode QR dari cetakan foto Anda.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              href="/"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border-2 border-[#233958] bg-[#FFCF36] hover:bg-[#f5c123] text-[#233958] text-xs font-black uppercase tracking-wider shadow-[2px_2px_0_#233958] transition-all"
            >
              Ke Beranda
            </Link>
            <Link
              href="/events"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border-2 border-[#233958] bg-[#233958] hover:bg-[#1a2b40] text-white text-xs font-black uppercase tracking-wider shadow-[2px_2px_0_#233958] transition-all"
            >
              Lihat Galeri Acara
            </Link>
          </div>
        </div>
      </div>
    );
  }

  // Admin Settings State
  const [boothSettings, setBoothSettings] = useState<BoothSettingsData>({
    mode: 'MODEL_1',
    captureDuration: 60,
    stylingDuration: 120,
    autoBurstInterval: 4,
    defaultLayout: '4-cut',
    defaultStyle: 'signature',
    cameraAdapter: 'opencv',
    printerName: null,
    printerCopies: 1,
    silentPrintEnabled: true,
  });

  const [isAdminDrawerOpen, setIsAdminDrawerOpen] = useState(false);

  // Flow Steps: 'idle' | 'guidance' | 'capturing' | 'review' | 'styling' | 'complete'
  const [step, setStep] = useState<'idle' | 'guidance' | 'capturing' | 'review' | 'styling' | 'complete'>('idle');

  // Camera & Media Streams
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraError, setCameraError] = useState<string | null>(null);

  // Timing & Countdown
  const [phaseSecondsLeft, setPhaseSecondsLeft] = useState(60);
  const [autoResetSeconds, setAutoResetSeconds] = useState(60);
  const [countdown, setCountdown] = useState<number | null>(null);
  const [useCountdown, setUseCountdown] = useState<boolean>(true);
  const [reviewSecondsLeft, setReviewSecondsLeft] = useState(30);
  const [isMuted, setIsMuted] = useState(false);
  const countdownTimerRef = useRef<any>(null);

  // Takes & Assets
  const [capturedTakes, setCapturedTakes] = useState<string[]>([]);
  const capturedTakesRef = useRef<string[]>([]);
  useEffect(() => {
    capturedTakesRef.current = capturedTakes;
  }, [capturedTakes]);
  const [liveTakes, setLiveTakes] = useState<LivePhotoTake[]>([]);
  const liveTakesRef = useRef<LivePhotoTake[]>([]);
  useEffect(() => {
    liveTakesRef.current = liveTakes;
  }, [liveTakes]);
  const [currentSlotIndex, setCurrentSlotIndex] = useState(0);
  const [model2PendingTake, setModel2PendingTake] = useState<string | null>(null);

  // Customization
  const [layoutId, setLayoutId] = useState<BoothLayout>('4-cut');
  const [styleId, setStyleId] = useState<BoothStyleId>('signature');
  const [filterType, setFilterType] = useState<string>('normal');
  const [loopMode, setLoopMode] = useState<'natural' | 'boomerang'>('natural');
  const [customCaption, setCustomCaption] = useState('POWERPLAY 3.0');
  const [finalStripUrl, setFinalStripUrl] = useState<string | null>(null);
  const [originalStripBase64, setOriginalStripBase64] = useState<string | null>(null);
  const [animatedGifUrl, setAnimatedGifUrl] = useState<string | null>(null);
  const [animatedGifBase64, setAnimatedGifBase64] = useState<string | null>(null);
  const [originalGifBase64, setOriginalGifBase64] = useState<string | null>(null);
  const [animatedVideoUrl, setAnimatedVideoUrl] = useState<string | null>(null);
  const [animatedVideoBase64, setAnimatedVideoBase64] = useState<string | null>(null);
  const [originalVideoBase64, setOriginalVideoBase64] = useState<string | null>(null);
  const videoRenderPromiseRef = useRef<Promise<void> | null>(null);
  const videoRenderedFilterRef = useRef<string | null>(null);
  const videoRenderedLayoutRef = useRef<string | null>(null);
  const videoRenderedStyleRef = useRef<string | null>(null);
  const gifRenderedFilterRef = useRef<string | null>(null);
  const gifRenderedLayoutRef = useRef<string | null>(null);
  const gifRenderedStyleRef = useRef<string | null>(null);

  // Live motion playback toggle
  const [isLivePreview, setIsLivePreview] = useState(false);
  const liveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const playerRef = useRef<any>(null);

  // Shutter Flash & Shutter Key
  const [isFlashing, setIsFlashing] = useState(false);
  const [isCapturingShot, setIsCapturingShot] = useState(false);
  const [autoBurstActive, setAutoBurstActive] = useState(false);
  const autoBurstTimer = useRef<any>(null);

  // Session Finalization & QR
  const [sessionEventId, setSessionEventId] = useState<string | undefined>();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [finalizing, setFinalizing] = useState(false);
  const [finalizeProgress, setFinalizeProgress] = useState(0);
  const [finalizeStepNum, setFinalizeStepNum] = useState(1);
  const [finalizeStepTitle, setFinalizeStepTitle] = useState('Memproses Hasil Foto');
  const [finalizeStepDetail, setFinalizeStepDetail] = useState('');
  const [finalizeStepBadge, setFinalizeStepBadge] = useState('');
  const [qrResult, setQrResult] = useState<BoothFinalizeResponse | null>(null);

  // Printing State
  const [isPrinting, setIsPrinting] = useState(false);
  const [printToast, setPrintToast] = useState<string | null>(null);

  // Cancel Dialog
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showZoomQr, setShowZoomQr] = useState(false);

  const toggleFullscreen = () => {
    if (typeof document === 'undefined') return;
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen()
        .then(() => setIsFullscreen(true))
        .catch(() => {});
    } else {
      document.exitFullscreen()
        .then(() => setIsFullscreen(false))
        .catch(() => {});
    }
  };

  useEffect(() => {
    const handleFsChange = () => {
      setIsFullscreen(Boolean(document.fullscreenElement));
    };
    document.addEventListener('fullscreenchange', handleFsChange);
    return () => document.removeEventListener('fullscreenchange', handleFsChange);
  }, []);

  const isRestoringRef = useRef(false);
  const gifRenderTimeoutRef = useRef<any>(null);

  // 1. Fetch active settings on mount & restore in-progress session if present
  useEffect(() => {
    getBoothSettings()
      .then((s) => {
        setBoothSettings(s);
        setLayoutId((prev) => (prev ? prev : (s.defaultLayout as BoothLayout)));
        setStyleId((prev) => (prev ? prev : (s.defaultStyle as BoothStyleId)));
      })
      .catch(() => {});

    // Check for saved session in IndexedDB
    let active = true;
    isRestoringRef.current = true;
    loadActiveSession().then((saved) => {
      if (!active || !saved) {
        isRestoringRef.current = false;
        return;
      }
      setSessionId(saved.sessionId);
      if (saved.sessionEventId) setSessionEventId(saved.sessionEventId);
      if (saved.layoutId) setLayoutId(saved.layoutId);
      if (saved.styleId) setStyleId(saved.styleId);
      if (saved.filterType) setFilterType(saved.filterType);
      if (saved.customCaption) setCustomCaption(saved.customCaption);
      if (saved.capturedTakes) setCapturedTakes(saved.capturedTakes);
      if (typeof saved.currentSlotIndex === 'number') setCurrentSlotIndex(saved.currentSlotIndex);
      if (saved.model2PendingTake) setModel2PendingTake(saved.model2PendingTake);
      if (saved.boothSettings) setBoothSettings(saved.boothSettings);
      if (saved.step && saved.step !== 'idle' && saved.step !== 'complete') {
        setStep(saved.step);
      }

      // Re-render strip if photos were saved
      if (saved.capturedTakes && saved.capturedTakes.length > 0) {
        renderStripWith({
          takes: saved.capturedTakes,
          layout: saved.layoutId,
          style: saved.styleId,
          filter: saved.filterType,
          caption: saved.customCaption,
        });
      }

      setTimeout(() => {
        isRestoringRef.current = false;
      }, 500);
    });

    return () => {
      active = false;
    };
  }, []);

  // Browser Reload Warning (beforeunload) when active photoshoot is in progress
  useEffect(() => {
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      if (step !== 'idle' && step !== 'complete') {
        e.preventDefault();
        e.returnValue = 'Sesi foto sedang berlangsung. Foto atau kemajuan Anda telah tersimpan, apakah yakin ingin memuat ulang?';
        return e.returnValue;
      }
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [step]);

  // Persist session state into IndexedDB whenever relevant photo state changes
  useEffect(() => {
    if (!sessionId || step === 'idle' || step === 'complete' || isRestoringRef.current) return;
    saveActiveSession({
      sessionId,
      sessionEventId,
      step,
      currentSlotIndex,
      capturedTakes,
      model2PendingTake,
      layoutId,
      styleId,
      filterType,
      customCaption,
      boothSettings,
      savedAt: Date.now(),
    });
  }, [sessionId, sessionEventId, step, currentSlotIndex, capturedTakes, model2PendingTake, layoutId, styleId, filterType, customCaption, boothSettings]);

  // 2. Camera Start/Stop with robust stream binding & callback ref
  const attachVideoRef = useCallback((node: HTMLVideoElement | null) => {
    videoRef.current = node;
    if (node && streamRef.current && streamRef.current.active) {
      if (node.srcObject !== streamRef.current) {
        node.srcObject = streamRef.current;
      }
      node.play().catch(() => {});
    }
  }, []);

  const startCamera = async () => {
    try {
      setCameraError(null);
      // Reuse live stream if already active
      if (
        streamRef.current &&
        streamRef.current.active &&
        streamRef.current.getVideoTracks().some((t) => t.readyState === 'live')
      ) {
        if (videoRef.current) {
          videoRef.current.srcObject = streamRef.current;
          videoRef.current.play().catch(() => {});
        }
        setCameraActive(true);
        return;
      }

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        throw new Error('Browser tidak mendukung akses kamera webcam.');
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 3840, min: 1920 },
          height: { ideal: 2160, min: 1080 },
          frameRate: { ideal: 30, min: 24 },
          facingMode: 'user',
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});
      }
      setCameraActive(true);
    } catch (err: any) {
      console.error('Camera access error:', err);
      const msg =
        err.name === 'NotAllowedError'
          ? 'Izin kamera ditolak. Klik ikon kamera/gembok di address bar browser dan pilih "Izinkan" (Allow).'
          : err.name === 'NotFoundError'
          ? 'Kamera tidak ditemukan. Pastikan webcam terpasang dan terdeteksi.'
          : err.name === 'NotReadableError'
          ? 'Kamera sedang digunakan oleh aplikasi lain. Tutup aplikasi tersebut dan klik Coba Lagi.'
          : err.message || 'Gagal mengakses kamera.';
      setCameraError(msg);
      setCameraActive(false);
    }
  };

  const stopCamera = () => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdown(null);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  };

  // Keep camera alive & re-bind whenever entering capture step
  useEffect(() => {
    if (step === 'capturing' || step === 'guidance') {
      if (!streamRef.current || !streamRef.current.active) {
        startCamera();
      } else if (videoRef.current && videoRef.current.srcObject !== streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
        videoRef.current.play().catch(() => {});
      }
    }
  }, [step]);

  // 3. Hardware Trigger & Keyboard Listeners (Spacebar & F12)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Secret Admin shortcut: Ctrl+Shift+A
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setIsAdminDrawerOpen(true);
        return;
      }

      // Shutter Trigger (Spacebar, Enter, or F12)
      if ((e.code === 'Space' || e.key === 'Enter' || e.key === 'F12') && !e.repeat) {
        if (step === 'capturing') {
          e.preventDefault();
          startCountdownAndShoot();
        } else if (step === 'review') {
          e.preventDefault();
          handleAcceptModel2Shot();
        }
      }

      // Retake Key (R or Backspace)
      if ((e.key.toLowerCase() === 'r' || e.key === 'Backspace') && !e.repeat) {
        if (step === 'review') {
          e.preventDefault();
          handleRetakeModel2Shot();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [step, isCapturingShot, boothSettings.mode, countdown, useCountdown, model2PendingTake, currentSlotIndex, capturedTakes, layoutId]);

  // Hook into Electron window.kioskBridge if in Native mode
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const bridge = (window as any).kioskBridge;
      if (bridge?.onHardwareTrigger) {
        const unsub = bridge.onHardwareTrigger(() => {
          if (step === 'capturing') {
            startCountdownAndShoot();
          } else if (step === 'review') {
            handleAcceptModel2Shot();
          }
        });
        return () => unsub?.();
      }
    }
  }, [step, isCapturingShot, countdown, useCountdown, model2PendingTake, currentSlotIndex, capturedTakes, layoutId]);

  // Countdown & Shutter Trigger
  const startCountdownAndShoot = () => {
    if (isCapturingShot) return;

    if (!useCountdown) {
      triggerShutter();
      return;
    }

    if (countdown !== null) {
      // Snap immediately if already counting down
      if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
      setCountdown(null);
      triggerShutter();
      return;
    }

    let count = 3;
    setCountdown(count);
    boothSound.playCountdownBeep(false);
    countdownTimerRef.current = setInterval(() => {
      count -= 1;
      if (count <= 0) {
        if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
        setCountdown(null);
        triggerShutter();
      } else {
        setCountdown(count);
        boothSound.playCountdownBeep(count === 1);
      }
    }, 1000);
  };

  // 4. Shutter Trigger
  const triggerShutter = async () => {
    if (isCapturingShot) return;
    if (!videoRef.current || !streamRef.current) {
      startCamera();
      return;
    }
    setIsCapturingShot(true);

    // Flash animation and shutter sound
    setIsFlashing(true);
    boothSound.playShutterSound();
    setTimeout(() => setIsFlashing(false), 200);

    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    const width = video.videoWidth || 1920;
    const height = video.videoHeight || 1080;
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (ctx) {
      ctx.imageSmoothingEnabled = true;
      ctx.imageSmoothingQuality = 'high';
      // Mirror horizontally so the captured photo aligns with the viewfinder mirror
      ctx.translate(width, 0);
      ctx.scale(-1, 1);
      ctx.drawImage(video, 0, 0, width, height);
    }
    // Razor-sharp Full HD capture with pristine color fidelity
    const stillDataUrl = canvas.toDataURL('image/jpeg', 0.96);

    // Record 3.2s live clip in background with 32 sampled frames for silky smooth motion
    let liveTake: LivePhotoTake | null = null;
    try {
      liveTake = await recordLivePhotoTake(video, streamRef.current, {
        durationMs: 3200,
        sampleCount: 32,
      });
    } catch {}

    if (boothSettings.mode === 'MODEL_1') {
      // Model 1: Add to unlimited takes pool
      setCapturedTakes((prev) => {
        const updated = [...prev, stillDataUrl];
        capturedTakesRef.current = updated;
        return updated;
      });
      if (liveTake) {
        liveTakesRef.current = [...liveTakesRef.current, liveTake];
        setLiveTakes((prev) => [...prev, liveTake!]);
      }
      setIsCapturingShot(false);
    } else {
      // Model 2: Store pending take and show instant review card
      setModel2PendingTake(stillDataUrl);
      if (liveTake) {
        liveTakesRef.current = [...liveTakesRef.current, liveTake];
        setLiveTakes((prev) => [...prev, liveTake!]);
      }
      setStep('review');
      setIsCapturingShot(false);
    }
  };

  // 5. Timer Controls
  // Reset countdown duration whenever step changes
  useEffect(() => {
    if (step === 'capturing') {
      setPhaseSecondsLeft(boothSettings.captureDuration || 60);
    } else if (step === 'styling') {
      setPhaseSecondsLeft(boothSettings.stylingDuration || 120);
    }
  }, [step, boothSettings.captureDuration, boothSettings.stylingDuration]);

  // Tick countdown timer
  useEffect(() => {
    if (step !== 'capturing' && step !== 'styling') return;

    const timer = setInterval(() => {
      setPhaseSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [step]);

  // Handle phase timeout cleanly when countdown reaches 0 without reducer side-effects
  useEffect(() => {
    if (phaseSecondsLeft === 0) {
      if (step === 'capturing') {
        finishCapturePhase();
      } else if (step === 'styling') {
        finalizeAndGenerateQR();
      }
    }
  }, [phaseSecondsLeft, step]);

  // Auto Reset Timer in Complete Screen
  useEffect(() => {
    if (step === 'complete') {
      const timer = setInterval(() => {
        setAutoResetSeconds((prev) => {
          if (prev <= 1) {
            clearInterval(timer);
            resetToIdle();
            return 60;
          }
          return prev - 1;
        });
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [step]);

  // Model 2 Review Auto-Accept Inactivity Timer (30 seconds)
  useEffect(() => {
    if (step !== 'review' || !model2PendingTake) {
      setReviewSecondsLeft(30);
      return;
    }
    setReviewSecondsLeft(30);
    const timer = setInterval(() => {
      setReviewSecondsLeft((prev) => {
        if (prev <= 1) {
          clearInterval(timer);
          handleAcceptModel2Shot();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => clearInterval(timer);
  }, [step, model2PendingTake, currentSlotIndex, layoutId, capturedTakes]);

  // Model 1 Auto Burst Interval
  const toggleAutoBurst = () => {
    if (autoBurstActive) {
      clearInterval(autoBurstTimer.current);
      autoBurstTimer.current = null;
      setAutoBurstActive(false);
    } else {
      setAutoBurstActive(true);
      triggerShutter();
      autoBurstTimer.current = setInterval(() => {
        triggerShutter();
      }, (boothSettings.autoBurstInterval || 4) * 1000);
    }
  };

  // Start Session (User clicks "SENTUH UNTUK MULAI")
  const handleStartSession = async () => {
    setCapturedTakes([]);
    capturedTakesRef.current = [];
    cleanupLivePhotoTakes(liveTakes);
    setLiveTakes([]);
    setCurrentSlotIndex(0);
    setModel2PendingTake(null);
    setFinalStripUrl(null);
    setAnimatedGifUrl(null);
    setAnimatedGifBase64(null);
    setAnimatedVideoUrl(null);
    setAnimatedVideoBase64(null);

    // Call start session API
    try {
      const res = await startBoothSession({
        mode: boothSettings.mode,
        eventSlug: (boothSettings as any).activeEventSlug || 'powerplay-photobooth',
      });
      setSessionId(res.sessionId);
      setSessionEventId(res.eventId || undefined);
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Gagal memulai sesi. Silakan coba kembali.');
      return;
    }

    setStep('capturing');
    setPhaseSecondsLeft(boothSettings.captureDuration || 60);
    startCamera();
  };

  // Guidance -> Capturing
  const handleProceedToCapture = () => {
    setStep('capturing');
    setPhaseSecondsLeft(boothSettings.captureDuration || 60);
    startCamera();
  };

  // Model 2: Accept or Retake
  const handleAcceptModel2Shot = () => {
    if (!model2PendingTake) return;
    const newTakes = [...capturedTakes, model2PendingTake];
    capturedTakesRef.current = newTakes;
    setCapturedTakes(newTakes);
    setModel2PendingTake(null);

    const layoutDef = getBoothLayout(layoutId);
    if (newTakes.length >= layoutDef.shots) {
      // All slots filled -> proceed to styling
      finishCapturePhase();
    } else {
      // Next slot
      setCurrentSlotIndex((prev) => prev + 1);
      setStep('capturing');
    }
  };

  const handleRetakeModel2Shot = () => {
    // Discard pending take and re-shoot current slot
    setModel2PendingTake(null);
    setStep('capturing');
  };

  // Finish Capture -> Styling
  const finishCapturePhase = async () => {
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
      setCountdown(null);
    }
    if (autoBurstTimer.current) {
      clearInterval(autoBurstTimer.current);
      autoBurstTimer.current = null;
      setAutoBurstActive(false);
    }

    let takesToUse = capturedTakesRef.current.length > 0 ? [...capturedTakesRef.current] : [...capturedTakes];
    let currentLive = liveTakesRef.current.length > 0 ? [...liveTakesRef.current] : [...liveTakes];

    // If an unconfirmed pending shot from Model 2 exists, auto-accept it
    if (model2PendingTake && !takesToUse.includes(model2PendingTake)) {
      takesToUse.push(model2PendingTake);
      setModel2PendingTake(null);
    }

    const layoutDef = getBoothLayout(layoutId);
    const neededShots = layoutDef.shots;

    // AUTO-CAPTURE ON TIMEOUT:
    // If fewer photos than required by layout (timeout occurred while posing or 0 photos taken),
    // snap the live frame directly from the active camera BEFORE stopping stream!
    if (takesToUse.length < neededShots && videoRef.current) {
      try {
        const video = videoRef.current;
        if (video.readyState >= 2 && (video.videoWidth > 0 || video.clientWidth > 0)) {
          const width = video.videoWidth || 1920;
          const height = video.videoHeight || 1080;
          const canvas = document.createElement('canvas');
          canvas.width = width;
          canvas.height = height;
          const ctx = canvas.getContext('2d', { alpha: false });
          if (ctx) {
            ctx.imageSmoothingEnabled = true;
            ctx.imageSmoothingQuality = 'high';
            ctx.translate(width, 0);
            ctx.scale(-1, 1);
            ctx.drawImage(video, 0, 0, width, height);
          }
          const timeoutSnap = canvas.toDataURL('image/jpeg', 0.96);

          // Trigger shutter sound and flash so participant knows the photo was captured
          boothSound.playShutterSound();
          setIsFlashing(true);
          setTimeout(() => setIsFlashing(false), 200);

          takesToUse.push(timeoutSnap);

          // RECORD OR SYNTHESIZE LIVE VIDEO CLIP FOR THE TIMEOUT SHOT
          let timeoutLive: LivePhotoTake | null = null;
          if (streamRef.current && streamRef.current.active) {
            try {
              timeoutLive = await recordLivePhotoTake(video, streamRef.current, {
                durationMs: 3200,
                sampleCount: 32,
              });
            } catch (err) {
              console.warn('Could not record live video for timeout shot:', err);
            }
          }
          if (!timeoutLive) {
            timeoutLive = await createLiveTakeFromStill(timeoutSnap, 3200);
          }
          currentLive.push(timeoutLive);
        }
      } catch (err) {
        console.warn('Could not auto-capture live frame on timeout:', err);
      }
    }

    // If still fewer takes than neededShots, fill remaining slots with the latest captured photo and live take
    if (takesToUse.length > 0) {
      const lastPhoto = takesToUse[takesToUse.length - 1];
      const lastLive = currentLive.length > 0 ? currentLive[currentLive.length - 1] : null;
      while (takesToUse.length < neededShots) {
        takesToUse.push(lastPhoto);
        if (lastLive) {
          currentLive.push(lastLive);
        }
      }
    } else {
      // Total fallback if camera was completely unavailable
      takesToUse = Array.from({ length: neededShots }, () => '/photos/studio/portrait.jpg');
      for (const snap of takesToUse) {
        const synth = await createLiveTakeFromStill(snap, 3200);
        currentLive.push(synth);
      }
    }

    // Ensure every single slot in takesToUse has a matching valid LivePhotoTake
    while (currentLive.length < takesToUse.length) {
      const idx = currentLive.length;
      const snap = takesToUse[idx] || takesToUse[takesToUse.length - 1];
      const synth = await createLiveTakeFromStill(snap, 3200);
      currentLive.push(synth);
    }

    // Synchronously update BOTH refs and state so subsequent phases and finalization have all takes
    liveTakesRef.current = currentLive;
    setLiveTakes(currentLive);
    capturedTakesRef.current = takesToUse;
    setCapturedTakes(takesToUse);

    // Stop camera now that all frames and clips are safely secured
    stopCamera();

    // Render high-DPI strip with the complete photos array
    await renderStripWith({ takes: takesToUse });

    setStep('styling');
    setPhaseSecondsLeft(boothSettings.stylingDuration || 120);
  };

  // Render High-DPI Strip Canvas with explicit param overrides to avoid stale React closures
  const renderStripWith = async (params?: {
    takes?: string[];
    layout?: BoothLayout;
    style?: BoothStyleId;
    filter?: string;
    caption?: string;
  }) => {
    const activeLayout = params?.layout ?? layoutId;
    const activeStyle = params?.style ?? styleId;
    const activeFilter = params?.filter ?? filterType;
    const activeCaption = params?.caption ?? customCaption;
    const activeTakes = params?.takes ?? (capturedTakesRef.current.length > 0 ? capturedTakesRef.current : capturedTakes);

    const photos = activeTakes.length > 0 ? activeTakes : ['/photos/studio/portrait.jpg'];

    try {
      const layoutDef = getBoothLayout(activeLayout);
      const filledPhotos = Array.from({ length: layoutDef.shots }, (_, i) => photos[i % photos.length]);

      // 1. Instant 2D Canvas Strip Render (< 40ms)
      const result = await renderPhotoStrip({
        shots: filledPhotos,
        layout: activeLayout,
        style: activeStyle,
        filter: activeFilter,
        title: activeCaption,
      });

      setFinalStripUrl(result.dataUrl);

      // Render original clean strip if a filter is active
      if (activeFilter && activeFilter !== 'normal' && activeFilter !== 'none') {
        renderPhotoStrip({
          shots: filledPhotos,
          layout: activeLayout,
          style: activeStyle,
          filter: 'normal',
          title: activeCaption,
        })
          .then((origRes) => {
            setOriginalStripBase64(origRes.dataUrl);
          })
          .catch(() => {});
      } else {
        setOriginalStripBase64(null);
      }

      // 2. Debounce heavy GIF and Video generation (350ms) to ensure instant, fluid styling switches
      if (gifRenderTimeoutRef.current) {
        clearTimeout(gifRenderTimeoutRef.current);
      }

      if (photos.length > 0) {
        const renderAsyncMedia = async () => {
          const currentTakes = liveTakesRef.current.length > 0 ? liveTakesRef.current : liveTakes;
          const slots: AnimatedFrameSlot[] = filledPhotos.map((photo, i) => {
            const take = currentTakes[i % Math.max(1, currentTakes.length)];
            return {
              frames: take && take.frames && take.frames.length > 0 ? take.frames : [photo],
              stillUrl: photo,
            };
          });

          // 1. Render Buttery-Smooth 30fps Video Strip (MP4 / WebM)
          try {
            const vidResult = await renderAnimatedStripVideo({
              slots,
              layout: activeLayout,
              style: activeStyle,
              filter: activeFilter,
              title: activeCaption,
              loopMode,
            });
            const url = URL.createObjectURL(vidResult.blob);
            setAnimatedVideoUrl(url);
            setAnimatedVideoBase64(vidResult.dataUrl);
            videoRenderedFilterRef.current = activeFilter;
            videoRenderedLayoutRef.current = activeLayout;
            videoRenderedStyleRef.current = activeStyle;
          } catch (err) {
            console.warn('Could not render video strip:', err);
          }

          // 1b. Render Original Video Strip (if filtered)
          if (activeFilter && activeFilter !== 'normal' && activeFilter !== 'none') {
            try {
              const origVidResult = await renderAnimatedStripVideo({
                slots,
                layout: activeLayout,
                style: activeStyle,
                filter: 'normal',
                title: activeCaption,
                loopMode,
              });
              setOriginalVideoBase64(origVidResult.dataUrl);
            } catch (err) {
              console.warn('Could not render original video strip:', err);
            }
          } else {
            setOriginalVideoBase64(null);
          }

          // 2. Render High-Resolution Looping Animated GIF
          try {
            const blob = await renderAnimatedStripGif({
              slots,
              layout: activeLayout,
              style: activeStyle,
              filter: activeFilter,
              title: activeCaption,
              loopMode,
            });
            const url = URL.createObjectURL(blob);
            setAnimatedGifUrl(url);

            const reader = new FileReader();
            reader.onloadend = () => {
              if (typeof reader.result === 'string') {
                setAnimatedGifBase64(reader.result);
                gifRenderedFilterRef.current = activeFilter;
                gifRenderedLayoutRef.current = activeLayout;
                gifRenderedStyleRef.current = activeStyle;
              }
            };
            reader.readAsDataURL(blob);
          } catch (err) {
            console.warn('Could not render gif strip:', err);
          }

          // 2b. Render Original GIF (if filtered)
          if (activeFilter && activeFilter !== 'normal' && activeFilter !== 'none') {
            try {
              const origBlob = await renderAnimatedStripGif({
                slots,
                layout: activeLayout,
                style: activeStyle,
                filter: 'normal',
                title: activeCaption,
                loopMode,
              });
              const reader = new FileReader();
              reader.onloadend = () => {
                if (typeof reader.result === 'string') {
                  setOriginalGifBase64(reader.result);
                }
              };
              reader.readAsDataURL(origBlob);
            } catch {}
          } else {
            setOriginalGifBase64(null);
          }
        };

        const renderPromise = new Promise<void>((resolve) => {
          gifRenderTimeoutRef.current = setTimeout(async () => {
            try {
              await renderAsyncMedia();
            } finally {
              resolve();
            }
          }, 350);
        });
        videoRenderPromiseRef.current = renderPromise;
      }
    } catch (err) {
      console.warn('Could not render strip:', err);
    }
  };

  const renderStrip = (photos: string[]) => renderStripWith({ takes: photos });

  // Finalize Session & Create QR
  const finalizeAndGenerateQR = async () => {
    if (finalizing) return;
    setFinalizing(true);
    setFinalizeProgress(10);
    setFinalizeStepNum(1);
    setFinalizeStepTitle('Menerapkan Filter Tone');
    setFinalizeStepDetail('Menerapkan efek tone pilihan pada strip foto...');
    setFinalizeStepBadge(filterType !== 'normal' ? `Tone: ${filterType}` : 'Original Tone');

    try {
      if (!sessionId) {
        // Fallback: start session if missing
        try {
          const newSess = await startBoothSession({
            mode: boothSettings.mode,
            eventSlug: (boothSettings as any).activeEventSlug || 'powerplay-photobooth',
          });
          setSessionId(newSess.sessionId);
          if (newSess.eventId) setSessionEventId(newSess.eventId);
        } catch {}
      }

      const activeSessionId = sessionId;
      if (!activeSessionId) throw new Error('Sesi belum tersedia. Mulai kembali dari halaman awal.');

      // Await video rendering promise if active to avoid finalizing an empty or stub video
      if (videoRenderPromiseRef.current) {
        try {
          await Promise.race([
            videoRenderPromiseRef.current,
            new Promise((resolve) => setTimeout(resolve, 3500)),
          ]);
        } catch {}
      }

      const takesToSave = capturedTakesRef.current.length > 0 ? capturedTakesRef.current : capturedTakes;
      const photos = takesToSave.length > 0 ? takesToSave : ['/photos/studio/portrait.jpg'];
      const layoutDef = getBoothLayout(layoutId);
      const filledPhotos = Array.from({ length: layoutDef.shots }, (_, i) => photos[i % photos.length]);

      let stripBase64 = finalStripUrl;

      // Guarantee stripBase64 is a valid PNG DataURL before calling finalize API
      if (!stripBase64 || !stripBase64.startsWith('data:image/png;base64,')) {
        const result = await renderPhotoStrip({
          shots: filledPhotos,
          layout: layoutId,
          style: styleId,
          filter: filterType,
          title: customCaption,
        });

        stripBase64 = result.dataUrl;
        setFinalStripUrl(stripBase64);
      }

      // Guarantee originalStripBase64 if filtered
      let origStripBase64 = originalStripBase64;
      if ((!origStripBase64 || !origStripBase64.startsWith('data:image/png;base64,')) && filterType !== 'normal' && filterType !== 'none') {
        try {
          const origRes = await renderPhotoStrip({
            shots: filledPhotos,
            layout: layoutId,
            style: styleId,
            filter: 'normal',
            title: customCaption,
          });
          origStripBase64 = origRes.dataUrl;
          setOriginalStripBase64(origStripBase64);
        } catch {}
      }

      // Step 2: Render animated video strip (30 FPS HD)
      setFinalizeProgress(35);
      setFinalizeStepNum(2);
      setFinalizeStepTitle('Merender Video Strip HD 30 FPS');
      setFinalizeStepDetail('Menghasilkan rekaman strip animasi 30 FPS mulus berkecepatan 1.0x normal...');
      setFinalizeStepBadge('HD 30 FPS Studio Video');

      // Guarantee video matching active filter, layout, and style
      const isVideoMatching =
        animatedVideoBase64 &&
        animatedVideoBase64.startsWith('data:video/') &&
        videoRenderedFilterRef.current === filterType &&
        videoRenderedLayoutRef.current === layoutId &&
        videoRenderedStyleRef.current === styleId;

      let validWebmBase64: string | undefined = undefined;
      let validOrigWebmBase64: string | undefined = undefined;

      if (isVideoMatching) {
        validWebmBase64 = animatedVideoBase64!;
        validOrigWebmBase64 =
          filterType !== 'normal' &&
          filterType !== 'none' &&
          originalVideoBase64 &&
          originalVideoBase64.startsWith('data:video/')
            ? originalVideoBase64
            : undefined;
      }

      // If video does not match active filter or if original video is missing when filtered:
      if (!isVideoMatching || ((filterType !== 'normal' && filterType !== 'none') && !validOrigWebmBase64)) {
        try {
          const currentTakes = liveTakesRef.current.length > 0 ? liveTakesRef.current : liveTakes;
          const slots: AnimatedFrameSlot[] = filledPhotos.map((photo, i) => {
            const take = currentTakes[i % Math.max(1, currentTakes.length)];
            return {
              frames: take && take.frames && take.frames.length > 0 ? take.frames : [photo],
              stillUrl: photo,
            };
          });

          if (!isVideoMatching) {
            const vidRes = await renderAnimatedStripVideo({
              slots,
              layout: layoutId,
              style: styleId,
              filter: filterType,
              title: customCaption,
              loopMode,
            });
            validWebmBase64 = vidRes.dataUrl;
            setAnimatedVideoBase64(vidRes.dataUrl);
            videoRenderedFilterRef.current = filterType;
            videoRenderedLayoutRef.current = layoutId;
            videoRenderedStyleRef.current = styleId;
          }

          if (filterType !== 'normal' && filterType !== 'none') {
            if (!validOrigWebmBase64) {
              const origVidRes = await renderAnimatedStripVideo({
                slots,
                layout: layoutId,
                style: styleId,
                filter: 'normal',
                title: customCaption,
                loopMode,
              });
              validOrigWebmBase64 = origVidRes.dataUrl;
              setOriginalVideoBase64(origVidRes.dataUrl);
            }
          } else {
            validOrigWebmBase64 = undefined;
            setOriginalVideoBase64(null);
          }
        } catch (e) {
          console.warn('Could not generate video on-demand during finalize:', e);
        }
      }

      // Guarantee GIF matching active filter, layout, and style
      const isGifMatching =
        animatedGifBase64 &&
        animatedGifBase64.startsWith('data:image/gif;base64,') &&
        gifRenderedFilterRef.current === filterType &&
        gifRenderedLayoutRef.current === layoutId &&
        gifRenderedStyleRef.current === styleId;

      let validGifBase64: string | undefined = undefined;
      let validOrigGifBase64: string | undefined = undefined;

      if (isGifMatching) {
        validGifBase64 = animatedGifBase64!;
        validOrigGifBase64 =
          filterType !== 'normal' &&
          filterType !== 'none' &&
          originalGifBase64 &&
          originalGifBase64.startsWith('data:image/gif;base64,')
            ? originalGifBase64
            : undefined;
      }

      if (!isGifMatching || ((filterType !== 'normal' && filterType !== 'none') && !validOrigGifBase64)) {
        try {
          const currentTakes = liveTakesRef.current.length > 0 ? liveTakesRef.current : liveTakes;
          const slots: AnimatedFrameSlot[] = filledPhotos.map((photo, i) => {
            const take = currentTakes[i % Math.max(1, currentTakes.length)];
            return {
              frames: take && take.frames && take.frames.length > 0 ? take.frames : [photo],
              stillUrl: photo,
            };
          });

          if (!isGifMatching) {
            const blob = await renderAnimatedStripGif({
              slots,
              layout: layoutId,
              style: styleId,
              filter: filterType,
              title: customCaption,
              loopMode,
            });
            validGifBase64 = await blobToDataUrl(blob);
            setAnimatedGifBase64(validGifBase64);
            gifRenderedFilterRef.current = filterType;
            gifRenderedLayoutRef.current = layoutId;
            gifRenderedStyleRef.current = styleId;
          }

          if (filterType !== 'normal' && filterType !== 'none') {
            if (!validOrigGifBase64) {
              const origBlob = await renderAnimatedStripGif({
                slots,
                layout: layoutId,
                style: styleId,
                filter: 'normal',
                title: customCaption,
                loopMode,
              });
              validOrigGifBase64 = await blobToDataUrl(origBlob);
              setOriginalGifBase64(validOrigGifBase64);
            }
          } else {
            validOrigGifBase64 = undefined;
            setOriginalGifBase64(null);
          }
        } catch (e) {
          console.warn('Could not generate GIF on-demand during finalize:', e);
        }
      }

      // Step 3: Sequential Take Video & Still Preparation (1-by-1 to prevent encoder throttling)
      setFinalizeStepNum(3);
      setFinalizeStepTitle('Menyiapkan Video & Foto Satuan');
      setFinalizeStepBadge('Dual-Asset Original & Filtered');

      const rawTakesPayload: any[] = [];
      const currentTakes = liveTakesRef.current.length > 0 ? liveTakesRef.current : liveTakes;

      for (let idx = 0; idx < takesToSave.length; idx++) {
        const img = takesToSave[idx];
        const matchingLive = currentTakes[idx];
        setFinalizeStepDetail(`Menyiapkan video & foto take ${idx + 1} dari ${takesToSave.length}...`);
        setFinalizeProgress(60 + Math.round(((idx + 1) / takesToSave.length) * 25));

        let videoBase64: string | undefined;
        let videoFilteredBase64: string | undefined;

        if (matchingLive?.videoBlob) {
          try {
            videoBase64 = await blobToDataUrl(matchingLive.videoBlob);
          } catch (e) {
            console.warn(`Could not read video blob for take ${idx}:`, e);
          }
        }
        if (!videoBase64) {
          try {
            const synth = await createLiveTakeFromStill(img, 2000);
            if (synth.videoBlob) {
              videoBase64 = await blobToDataUrl(synth.videoBlob);
            }
          } catch {}
        }

        let stillFilteredBase64: string | undefined;
        if (filterType !== 'normal' && filterType !== 'none') {
          try {
            stillFilteredBase64 = await applyFilterToImageDataUrl(img, filterType);
          } catch (e) {
            console.warn(`Could not apply filter to take ${idx}:`, e);
          }

          // Render hardware-accelerated filtered video clip from sampled live frames
          const filterCss = resolveFilterCss(filterType);
          const framesToFilter =
            matchingLive?.frames && matchingLive.frames.length > 0
              ? matchingLive.frames
              : Array.from({ length: 24 }, () => stillFilteredBase64 || img);

          try {
            const filteredBlob = await createFilteredVideoFromFrames(framesToFilter, filterCss, {
              durationMs: 2000,
              fps: 30,
              loopMode,
            });
            if (filteredBlob) {
              videoFilteredBase64 = await blobToDataUrl(filteredBlob);
            }
          } catch (e) {
            console.warn(`Could not render filtered video clip for take ${idx}:`, e);
          }
        }

        rawTakesPayload.push({
          index: idx,
          stillBase64: img,
          stillFilteredBase64,
          videoBase64: videoBase64 && videoBase64.startsWith('data:video/') ? videoBase64 : undefined,
          videoFilteredBase64: videoFilteredBase64 && videoFilteredBase64.startsWith('data:video/') ? videoFilteredBase64 : undefined,
        });
      }

      // Step 4: Instant Fast Claim Reservation (<50ms) for Instant QR Generation
      setFinalizeProgress(95);
      setFinalizeStepNum(4);
      setFinalizeStepTitle('Menyiapkan Kode QR & Akses');
      setFinalizeStepDetail('Mendaftarkan sesi foto & menghasilkan kode QR instan...');
      setFinalizeStepBadge('Instan QR <50ms');

      let reservedClaim: any = null;
      try {
        reservedClaim = await reserveBoothClaim({
          sessionId: activeSessionId,
          eventId: sessionEventId,
          eventSlug: (boothSettings as any).activeEventSlug || 'powerplay-photobooth',
          mode: boothSettings.mode,
          layout: layoutId,
          style: styleId,
          filterType,
        });
      } catch (reserveErr) {
        console.warn('Fast claim reservation fallback:', reserveErr);
      }

      const claimToken = reservedClaim?.claimToken || activeSessionId;
      let rawClaimUrl = reservedClaim?.claimUrl || `/c/${claimToken}`;
      // Ensure absolute URL for mobile phone camera QR scanners across platforms/domains
      const vaultBase = (process.env.NEXT_PUBLIC_CLIENT_VAULT_URL || (typeof window !== 'undefined' && window.location.origin.includes(':3000') ? window.location.origin.replace(':3000', ':3001') : '')).replace(/\/+$/, '');
      const claimUrl = (rawClaimUrl.startsWith('http://') || rawClaimUrl.startsWith('https://'))
        ? rawClaimUrl
        : (vaultBase ? `${vaultBase}${rawClaimUrl.startsWith('/') ? '' : '/'}${rawClaimUrl}` : rawClaimUrl);
      const qrCodeData = claimUrl;

      const fastQrResult: BoothFinalizeResponse = {
        success: true,
        sessionId: activeSessionId,
        eventSlug: (boothSettings as any).activeEventSlug || 'powerplay-photobooth',
        claimId: reservedClaim?.claimId || activeSessionId,
        claimToken,
        claimUrl,
        qrCodeData,
        expiresAt: reservedClaim?.expiresAt || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        files: {},
        uploadStatus: 'PENDING_MEDIA',
      };

      // Set complete screen IMMEDIATELY so the guest can scan QR & grab physical print right away!
      setFinalizeProgress(100);
      setQrResult(fastQrResult);
      setStep('complete');
      setAutoResetSeconds(60);
      clearActiveSession(); // Session state secured

      try {
        confetti({ particleCount: 100, spread: 70, origin: { y: 0.5 } });
        boothSound.playSuccessChime();
      } catch {}

      // Asynchronously upload heavy media in background queue (resilient to weak/dropping venue Wi-Fi)
      const uploadPayload = {
        sessionId: activeSessionId,
        eventId: sessionEventId,
        eventSlug: (boothSettings as any).activeEventSlug || 'powerplay-photobooth',
        mode: boothSettings.mode,
        layout: layoutId,
        style: styleId,
        filterType,
        finalStripBase64: stripBase64,
        originalStripBase64: origStripBase64 && origStripBase64.startsWith('data:image/png;base64,') ? origStripBase64 : undefined,
        finalGifBase64: validGifBase64,
        originalGifBase64: validOrigGifBase64,
        finalWebmBase64: validWebmBase64,
        originalWebmBase64: validOrigWebmBase64,
        rawTakes: rawTakesPayload,
      };

      enqueueUploadJob({
        sessionId: activeSessionId,
        claimToken,
        claimUrl,
        payload: uploadPayload,
      }).catch((qErr) => {
        console.warn('Queue enqueue error, running fallback direct finalize:', qErr);
        finalizeBoothSession(uploadPayload).catch(() => {});
      });
    } catch (err: any) {
      console.error('Finalize session error:', err);
      alert('Gagal menyelesaikan sesi: ' + (err.message || 'Terjadi kesalahan sistem.'));
    } finally {
      setFinalizing(false);
    }
  };

  // Silent Print Action
  const handlePrintSilent = async () => {
    if (isPrinting || !finalStripUrl) return;
    setIsPrinting(true);
    setPrintToast(null);

    const copies = boothSettings.printerCopies || 1;

    try {
      // 1. Record print job in API
      if (sessionId) {
        await recordPrintJob(sessionId, copies);
      }

      // 2. Dispatch to hardware bridge or kiosk bridge
      const bridge = typeof window !== 'undefined' ? (window as any).kioskBridge : null;
      if (bridge?.printSilent) {
        await bridge.printSilent({
          image_path: finalStripUrl,
          copies,
          printer_name: boothSettings.printerName,
          layout: layoutId === '4-cut' ? 'strip_2x6' : 'card_4r',
        });
      } else {
        await fetch('http://127.0.0.1:8765/api/print/silent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            image_path: finalStripUrl,
            copies,
            printer_name: boothSettings.printerName,
            dry_run: true,
          }),
        });
      }

      setPrintToast(`Foto berhasil dikirim ke printer (${copies} lembar)!`);
    } catch {
      setPrintToast('Printer offline atau tidak terhubung.');
    } finally {
      setIsPrinting(false);
      setTimeout(() => setPrintToast(null), 5000);
    }
  };

  const resetToIdle = () => {
    stopCamera();
    if (countdownTimerRef.current) {
      clearInterval(countdownTimerRef.current);
      countdownTimerRef.current = null;
    }
    setCountdown(null);
    setStep('idle');
    setCapturedTakes([]);
    capturedTakesRef.current = [];
    cleanupLivePhotoTakes(liveTakesRef.current.length > 0 ? liveTakesRef.current : liveTakes);
    liveTakesRef.current = [];
    setLiveTakes([]);
    setFinalStripUrl(null);
    setOriginalStripBase64(null);
    setAnimatedGifUrl(null);
    setAnimatedGifBase64(null);
    setOriginalGifBase64(null);
    setAnimatedVideoUrl(null);
    setAnimatedVideoBase64(null);
    setOriginalVideoBase64(null);
    videoRenderPromiseRef.current = null;
    setQrResult(null);
    setShowCancelDialog(false);
    clearActiveSession();
  };

  return (
    <div className="powerplay-booth text-[#233958] relative select-none h-screen w-full overflow-hidden flex flex-col bg-[#FFF5DC]">
      
      {/* Shutter Flash Animation */}
      {isFlashing && (
        <div className="fixed inset-0 z-50 bg-white pointer-events-none animate-out fade-out duration-200" />
      )}

      {/* Top Bar: Event Badge, Active Mode, and Secret Admin Lock */}
      <header className="h-14 shrink-0 px-4 sm:px-6 flex items-center justify-between border-b-2 border-[#233958] bg-[#FFCF36] shadow-xs z-30">
        <div className="flex items-center gap-3">
          <span className="w-8 h-8 rounded-lg bg-[#233958] text-[#FFCF36] font-mono text-sm font-black flex items-center justify-center tracking-tighter shadow-[1px_1px_0_#233958]">
            CAM.
          </span>
          <div>
            <h1 className="text-sm font-black tracking-tight uppercase text-[#233958]">Powerplay 3.0 · Photobooth</h1>
            <span className="block text-[10px] font-bold text-[#233958]/80 leading-none">{language === 'id' ? 'Jepret bareng. Simpan ceritanya.' : 'Strike a pose. Keep the story.'}</span>
          </div>
        </div>

        <div className="flex items-center gap-2 sm:gap-3">
          <LanguageSwitcher />
          {step !== 'idle' && step !== 'complete' && (
            <button
              onClick={() => setShowCancelDialog(true)}
              className="px-3.5 py-1.5 rounded-lg border-2 border-[#233958] bg-white text-[#233958] hover:bg-red-50 hover:text-red-600 hover:border-red-600 text-xs font-bold transition-all shadow-[2px_2px_0_#233958]"
            >
              Batalkan Sesi
            </button>
          )}

          {/* Audio Sound Toggle */}
          <button
            onClick={() => {
              const next = !isMuted;
              setIsMuted(next);
              boothSound.setMuted(next);
            }}
            className="p-1.5 rounded-lg border-2 border-[#233958] bg-white hover:bg-[#FFF5DC] text-[#233958] transition-colors shadow-[2px_2px_0_#233958]"
            title={isMuted ? 'Nyalakan Audio (Unmute)' : 'Matikan Audio (Mute)'}
            aria-label={isMuted ? 'Nyalakan Audio' : 'Matikan Audio'}
          >
            {isMuted ? <VolumeX className="w-4 h-4 text-red-500" /> : <Volume2 className="w-4 h-4 text-[#233958]" />}
          </button>

          {/* Kiosk Fullscreen Toggle */}
          <button
            onClick={toggleFullscreen}
            className="p-1.5 rounded-lg border-2 border-[#233958] bg-white hover:bg-[#FFF5DC] text-[#233958] transition-colors shadow-[2px_2px_0_#233958]"
            title={isFullscreen ? 'Keluar Layar Penuh (Esc)' : 'Masuk Layar Penuh Kiosk (F11)'}
            aria-label={isFullscreen ? 'Keluar Layar Penuh' : 'Masuk Layar Penuh Kiosk'}
          >
            {isFullscreen ? <Minimize className="w-4 h-4 text-[#233958]" /> : <Maximize className="w-4 h-4 text-[#233958]" />}
          </button>

          {/* Secret Admin Button */}
          <button
            onClick={() => setIsAdminDrawerOpen(true)}
            className="p-1.5 rounded-lg border-2 border-[#233958] bg-white hover:bg-gray-100 text-[#233958] transition-colors shadow-[2px_2px_0_#233958]"
            title="Pengaturan Admin (Ctrl+Shift+A)"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* ======================================================== */}
      {/* 1. IDLE / ATTRACT SCREEN                                 */}
      {/* ======================================================== */}
      {cameraError && <div role="alert" className="mx-4 p-3 bg-red-50 text-red-800 border border-red-200 rounded text-sm">{cameraError}</div>}
      {step === 'idle' && (
        <main className="booth-attract flex-1 overflow-y-auto flex items-center justify-center p-4">
          <section className="booth-ticket" aria-labelledby="booth-welcome">
            <div className="booth-ticket-copy">
              <Link href="/" className="booth-back">← {language === 'id' ? 'Beranda' : 'Home'}</Link>
              <span className="pp-eyebrow">POWERPLAY 3.0 / PHOTO CLUB</span>
              <h2 id="booth-welcome">{language === 'id' ? 'Pasang gaya.' : 'Strike a pose.'}<br /><em>{language === 'id' ? 'Bikin cerita.' : 'Make a memory.'}</em></h2>
              <p>{language === 'id' ? 'Ajak teman lo, siapin pose terbaik, dan bawa pulang kenangan Powerplay.' : 'Bring your friends, find your best pose, and take your Powerplay memories home.'}</p>
              <button onClick={handleStartSession} className="pp-primary"><Camera size={22} /><span>{language === 'id' ? 'Yuk, mulai foto!' : 'Let’s take a photo!'}</span><ArrowRight size={20} /></button>
              <p className="booth-key-hint">{language === 'id' ? 'Sentuh tombol atau tekan Spasi untuk mulai.' : 'Tap the button or press Space to start.'}</p>
            </div>
            <div className="booth-ticket-art" aria-hidden="true">
              <span className="booth-art-badge">JEPRET! ✦</span>
              <div className="booth-sample-strip"><img src="/photos/studio/friends.jpg" alt="" /><img src="/photos/studio/gathering.jpg" alt="" /><span>POWERPLAY<br />3.0 ✦ CAM.</span></div>
              <span className="booth-art-caption">{language === 'id' ? 'Contoh tampilan · foto inspirasi' : 'Sample design · inspiration photos'}</span>
            </div>
            <ol className="booth-ticket-steps"><li><b>01</b>{language === 'id' ? 'Cek kamera & berpose' : 'Check camera & pose'}</li><li><b>02</b>{language === 'id' ? 'Pilih foto & bingkai' : 'Choose photos & frame'}</li><li><b>03</b>{language === 'id' ? 'Pindai QR di ponsel' : 'Scan QR on your phone'}</li></ol>
          </section>
        </main>
      )}

      {/* ======================================================== */}
      {/* 2. GUIDANCE / CAMERA PRE-CHECK MODAL                     */}
      {/* ======================================================== */}
      {step === 'guidance' && (
        <main className="flex-1 w-full min-h-0 overflow-y-auto flex flex-col items-center justify-center p-4 sm:p-6 animate-in fade-in duration-200">
          <div className="max-w-2xl w-full bg-white rounded-2xl border-2 sm:border-3 border-[#233958] p-5 sm:p-7 shadow-[6px_6px_0_#233958] flex flex-col items-center">
            <span className="font-mono text-[11px] font-black uppercase text-[#233958] tracking-wider bg-[#FFCF36] border border-[#233958] px-3 py-1 rounded-full mb-2">
              Langkah 1 dari 3 ✦ Persiapan
            </span>
            <h3 className="text-xl sm:text-2xl font-black text-[#233958] tracking-tight">
              Atur Posisi & Bersiap Pose
            </h3>
            <p className="text-xs text-gray-600 mt-1 text-center max-w-md">
              Pastikan wajah Anda terlihat jelas pada layar kamera sebelum pemotretan dimulai.
            </p>

            {/* Live Camera Viewfinder */}
            <div className="w-full aspect-[16/9] max-w-xl max-h-[46vh] bg-black rounded-xl overflow-hidden my-4 relative border-2 border-[#233958] shadow-inner flex items-center justify-center">
              <video
                ref={attachVideoRef}
                autoPlay
                playsInline
                muted
                style={{ filter: resolveFilterCss(filterType) }}
                className="w-full h-full object-cover scale-x-[-1]"
              />
              <div className="absolute inset-0 border border-white/20 pointer-events-none flex items-center justify-center">
                <div className="w-2/5 h-3/5 border-2 border-white/40 rounded-full" />
              </div>
              <div className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-black/60 text-white text-[10px] font-mono font-bold flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-ping" />
                <span>LIVE PREVIEW</span>
              </div>
            </div>

            <div className="w-full bg-[#FFF5DC] p-3.5 rounded-xl border border-[#233958]/20 text-xs text-[#233958] leading-relaxed mb-4">
              <p className="font-black mb-1 flex items-center gap-1.5">
                <Sparkles className="w-3.5 h-3.5 text-[#AD294F]" />
                <span>Tips Jepret Maksimal:</span>
              </p>
              <ul className="list-disc list-inside space-y-1 text-gray-700">
                <li>Tersedia <strong>{getBoothLayout(layoutId).shots} slot foto</strong> untuk strip Anda.</li>
                <li>Gunakan jeda <strong>Timer 3 Detik</strong> agar Anda dan teman-teman sempat berganti gaya.</li>
                <li>Setelah selesai, foto fisik langsung dicetak dan berkas digital diakses via QR code.</li>
              </ul>
            </div>

            <button
              onClick={handleProceedToCapture}
              className="w-full py-3.5 rounded-xl bg-[#233958] hover:bg-[#1a2b40] text-white text-sm font-black uppercase tracking-wider shadow-[3px_3px_0_#233958] transition-all flex items-center justify-center gap-2"
            >
              <span>Mulai Sesi Sekarang</span>
              <ArrowRight className="w-4 h-4" />
            </button>
          </div>
        </main>
      )}

      {/* ======================================================== */}
      {/* 3. CAPTURING / SHUTTER SCREEN (STUDIO CONSOLE)           */}
      {/* ======================================================== */}
      {step === 'capturing' && (
        <main
          style={{ height: 'calc(100dvh - 3.5rem)', display: 'flex', flexDirection: 'row' }}
          className="flex-1 w-full min-h-0 p-2 sm:p-3 gap-3 items-stretch justify-center overflow-hidden animate-in fade-in duration-200"
        >
          {/* Viewfinder Main Console - Edge-to-Edge Camera Mirror */}
          <div className="flex-1 min-w-0 h-full relative rounded-2xl overflow-hidden border-2 sm:border-3 border-[#233958] shadow-[6px_6px_0_#233958] bg-[#111B27] flex flex-col justify-between p-3 sm:p-4">
            
            {/* Live Video Element - Fills Entire Viewfinder */}
            <video
              ref={attachVideoRef}
              autoPlay
              playsInline
              muted
              style={{ filter: resolveFilterCss(filterType) }}
              className="absolute inset-0 w-full h-full object-cover scale-x-[-1]"
            />

            {/* Framing Guides: Corner L-brackets & Crosshair */}
            <div className="absolute inset-6 sm:inset-10 pointer-events-none z-10">
              <div className="absolute top-0 left-0 w-7 h-7 border-t-2 border-l-2 border-white/70 rounded-tl-sm shadow-xs" />
              <div className="absolute top-0 right-0 w-7 h-7 border-t-2 border-r-2 border-white/70 rounded-tr-sm shadow-xs" />
              <div className="absolute bottom-0 left-0 w-7 h-7 border-b-2 border-l-2 border-white/70 rounded-bl-sm shadow-xs" />
              <div className="absolute bottom-0 right-0 w-7 h-7 border-b-2 border-r-2 border-white/70 rounded-br-sm shadow-xs" />
              <div className="absolute inset-0 flex items-center justify-center">
                <div className="w-8 h-0.5 bg-white/40 shadow-xs" />
                <div className="h-8 w-0.5 bg-white/40 absolute shadow-xs" />
              </div>
            </div>

            {/* Camera Connecting or Error Overlay */}
            {(!cameraActive || cameraError) && (
              <div className="absolute inset-0 bg-gray-950/95 flex flex-col items-center justify-center p-6 text-center text-white z-30">
                <div className="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center mb-3">
                  <Camera className="w-6 h-6 text-[#FFCF36] animate-pulse" />
                </div>
                <h4 className="text-sm font-bold text-white mb-1">
                  {cameraError ? 'Kamera Belum Aktif' : 'Menghubungkan ke Kamera...'}
                </h4>
                <p className="text-[11px] text-gray-300 max-w-xs mb-4 leading-relaxed">
                  {cameraError || 'Mohon izinkan akses webcam pada browser untuk menampilkan gambar langsung.'}
                </p>
                <button
                  type="button"
                  onClick={startCamera}
                  className="px-4 py-2 rounded-xl border-2 border-white bg-white hover:bg-gray-100 text-[#233958] font-bold text-xs uppercase tracking-wider transition-all shadow-md flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Coba Hubungkan Kamera</span>
                </button>
              </div>
            )}

            {/* Big Animated Countdown Overlay */}
            {countdown !== null && (
              <div className="absolute inset-0 bg-black/45 backdrop-blur-2xs z-30 flex flex-col items-center justify-center pointer-events-none animate-in fade-in duration-150">
                <span className="text-8xl sm:text-9xl font-black text-[#FFCF36] drop-shadow-[0_4px_20px_rgba(0,0,0,0.85)] font-mono animate-bounce">
                  {countdown}
                </span>
                <span className="mt-3 px-4 py-1.5 rounded-full bg-black/80 text-white font-bold text-xs uppercase tracking-wider border border-white/30 shadow-md">
                  Tahan pose... 📸
                </span>
              </div>
            )}

            {/* Floating Top HUD Bar */}
            <div className="relative z-20 w-full flex items-center justify-between gap-2 p-2 sm:p-2.5 rounded-xl bg-white/90 backdrop-blur-md border-2 border-[#233958] shadow-[3px_3px_0_#233958]">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-50 border border-red-200 text-red-600 font-mono text-[11px] font-bold">
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
                  <span>{boothSettings.mode === 'MODEL_1' ? 'BURST' : 'GUIDED'}</span>
                </span>
                <span className="text-xs font-black text-[#233958] hidden sm:inline">
                  Slot {currentSlotIndex + 1} dari {getBoothLayout(layoutId).shots}
                </span>
              </div>

              {/* Dynamic Pose Suggestion */}
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFCF36] border border-[#233958] text-[#233958] text-[11px] font-bold shadow-2xs truncate max-w-[150px] sm:max-w-xs">
                <Sparkles className="w-3.5 h-3.5 shrink-0 text-[#233958]" />
                <span className="truncate">
                  {DEFAULT_POSE_GUIDANCE[currentSlotIndex % DEFAULT_POSE_GUIDANCE.length]}
                </span>
              </div>

              {/* Live Filter Switcher Button */}
              <button
                type="button"
                onClick={() => {
                  const filters = PHOTOBOOTH_FILTERS;
                  const curIdx = filters.findIndex((f) => f.id === filterType);
                  const nextF = filters[(curIdx + 1) % filters.length];
                  setFilterType(nextF.id);
                  videoRenderedFilterRef.current = null;
                  gifRenderedFilterRef.current = null;
                  setAnimatedVideoBase64(null);
                  setAnimatedVideoUrl(null);
                  setOriginalVideoBase64(null);
                }}
                className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFF5DC] border border-[#233958] text-[#233958] text-[11px] font-mono font-black hover:bg-[#FFCF36] transition-all shadow-2xs shrink-0 cursor-pointer"
                title="Ganti Filter Warna Live"
              >
                <span>✨ {PHOTOBOOTH_FILTERS.find((f) => f.id === filterType)?.name || 'Original'}</span>
              </button>

              {/* Countdown Phase Timer */}
              <div className="flex items-center gap-1.5 font-mono font-black text-xs sm:text-sm text-red-600 bg-red-50 px-2.5 py-1 rounded-lg border border-red-200 shrink-0">
                <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-pulse" />
                <span>{phaseSecondsLeft}s</span>
              </div>
            </div>

            {/* Floating Bottom Shutter Controls Deck */}
            <div className="relative z-20 w-full flex items-center justify-between gap-3 p-2.5 sm:p-3 rounded-2xl bg-white/90 backdrop-blur-md border-2 border-[#233958] shadow-[4px_4px_0_#233958]">
              {/* Timer Toggle */}
              <button
                type="button"
                onClick={() => setUseCountdown((v) => !v)}
                className={`px-3 sm:px-4 py-2.5 rounded-xl border-2 border-[#233958] font-bold text-xs flex items-center gap-1.5 transition-all shadow-[2px_2px_0_#233958] ${
                  useCountdown
                    ? 'bg-[#FFCF36] text-[#233958]'
                    : 'bg-white text-gray-600 hover:bg-gray-50'
                }`}
                title="Beri jeda 3 detik sebelum mengambil foto"
              >
                <Clock className="w-4 h-4" />
                <span className="hidden sm:inline">{useCountdown ? 'Timer 3s Aktif' : 'Jepret Instan'}</span>
                <span className="sm:hidden">{useCountdown ? '3s' : 'Instan'}</span>
              </button>

              {/* Tactile Arcade Shutter Button */}
              <button
                type="button"
                onClick={startCountdownAndShoot}
                disabled={isCapturingShot}
                className="group relative flex items-center gap-2.5 sm:gap-3 px-6 sm:px-8 py-3 rounded-full bg-gradient-to-b from-red-500 to-red-600 hover:from-red-600 hover:to-red-700 active:scale-95 text-white font-black text-sm sm:text-base uppercase tracking-wider border-2 border-[#233958] shadow-[0_4px_0_#233958,0_8px_16px_rgba(239,68,68,0.35)] transition-all disabled:opacity-50"
              >
                <div className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center group-hover:scale-110 transition-transform">
                  <Camera className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <span>
                  {countdown !== null
                    ? `Jepret dalam ${countdown}s...`
                    : isCapturingShot
                    ? 'Menyimpan...'
                    : 'Ambil Foto'}
                </span>
                <span className="hidden sm:inline-block text-[10px] font-mono font-bold bg-white/20 border border-white/40 px-1.5 py-0.5 rounded">
                  SPASI
                </span>
              </button>

              {/* Right Action: Model 1 advance or Slot indicator */}
              {boothSettings.mode === 'MODEL_1' ? (
                <button
                  type="button"
                  onClick={finishCapturePhase}
                  disabled={capturedTakes.length === 0}
                  className="px-4 py-2.5 rounded-xl border-2 border-[#233958] bg-[#233958] hover:bg-[#1a2b40] text-white font-bold text-xs flex items-center gap-1.5 transition-all shadow-[2px_2px_0_#233958] disabled:opacity-40"
                >
                  <span>Selesai</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <div className="text-right pr-1">
                  <span className="text-[11px] font-mono font-black text-[#233958] block">
                    SLOT #{currentSlotIndex + 1}
                  </span>
                  <span className="text-[10px] text-[#233958]/70 hidden sm:block">
                    {getBoothLayout(layoutId).shots - currentSlotIndex} tersisa
                  </span>
                </div>
              )}
            </div>
          </div>

          {/* Side Filmstrip Live Progress Preview */}
          <div className="w-48 lg:w-56 shrink-0 h-full bg-[#FFCF36] border-2 sm:border-3 border-[#233958] shadow-[6px_6px_0_#233958] rounded-2xl p-3 flex flex-col justify-between hidden md:flex min-h-0 overflow-hidden">
            <div className="flex flex-col flex-1 min-h-0">
              <div className="flex items-center justify-between pb-2 border-b-2 border-[#233958] mb-2 shrink-0">
                <span className="font-mono text-[11px] font-black uppercase text-[#233958] tracking-wider">
                  FILMSTRIP ✦ {getBoothLayout(layoutId).shots} CUT
                </span>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white text-[#233958] border border-[#233958]">
                  {capturedTakes.length}/{getBoothLayout(layoutId).shots}
                </span>
              </div>

              <div className="flex-1 min-h-0 flex flex-col justify-between gap-1.5 py-1">
                {Array.from({ length: getBoothLayout(layoutId).shots }).map((_, idx) => {
                  const isTaken = idx < capturedTakes.length;
                  const isCurrent = boothSettings.mode === 'MODEL_2'
                    ? idx === currentSlotIndex
                    : idx === capturedTakes.length;
                  const photo = isTaken ? capturedTakes[idx] : null;
                  const pose = DEFAULT_POSE_GUIDANCE[idx % DEFAULT_POSE_GUIDANCE.length] || `Pose ${idx + 1}`;

                  return (
                    <div
                      key={idx}
                      className={`flex-1 min-h-0 rounded-lg overflow-hidden border-2 transition-all relative flex flex-col items-center justify-center ${
                        photo
                          ? 'border-[#233958] bg-white shadow-xs'
                          : isCurrent
                          ? 'border-red-600 bg-white/95 ring-2 ring-red-400 animate-pulse'
                          : 'border-dashed border-[#233958]/40 bg-white/35 text-[#233958]/50'
                      }`}
                    >
                      {photo ? (
                        <>
                          <img
                            src={photo}
                            alt={`Slot ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                          <span className="absolute bottom-1 right-1 w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[9px] font-bold shadow-xs">
                            ✓
                          </span>
                          <span className="absolute top-1 left-1 px-1 py-0.5 rounded bg-black/60 text-white text-[8px] font-mono font-bold">
                            #{idx + 1}
                          </span>
                        </>
                      ) : (
                        <div className="text-center p-1">
                          <span className={`text-[10px] font-mono font-black uppercase block ${isCurrent ? 'text-red-600' : 'text-[#233958]/60'}`}>
                            {isCurrent ? '🔴 DIFOTO' : `SLOT #${idx + 1}`}
                          </span>
                          <span className="text-[9px] text-[#233958]/70 block truncate max-w-[130px]">
                            {pose.split('/')[0]}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Filmstrip Footer */}
            <div className="pt-2 border-t-2 border-[#233958] text-center shrink-0">
              <span className="block font-black text-xs text-[#233958] tracking-widest uppercase">
                POWERPLAY 3.0
              </span>
              <span className="block font-mono text-[9px] text-[#233958]/70">
                CAM. PHOTO CLUB
              </span>
            </div>
          </div>

        </main>
      )}

      {/* ======================================================== */}
      {/* 4. MODEL 2: INSTANT REVIEW & RETAKE SCREEN               */}
      {/* ======================================================== */}
      {step === 'review' && model2PendingTake && (
        <main
          style={{ height: 'calc(100dvh - 3.5rem)', display: 'flex', flexDirection: 'row' }}
          className="flex-1 w-full min-h-0 p-2 sm:p-3 gap-3 items-stretch justify-center overflow-hidden animate-in fade-in duration-200"
        >
          {/* Review Main Console - Edge-to-Edge Photo Preview */}
          <div className="flex-1 min-w-0 h-full relative rounded-2xl overflow-hidden border-2 sm:border-3 border-[#233958] shadow-[6px_6px_0_#233958] bg-[#111B27] flex flex-col justify-between p-3 sm:p-4">
            
            {/* Captured Photo Element - Fills Entire Viewfinder */}
            <img
              src={model2PendingTake}
              alt={`Hasil Foto Slot ${currentSlotIndex + 1}`}
              className="absolute inset-0 w-full h-full object-cover"
            />

            {/* Framing Guides: Corner L-brackets */}
            <div className="absolute inset-6 sm:inset-10 pointer-events-none z-10">
              <div className="absolute top-0 left-0 w-7 h-7 border-t-2 border-l-2 border-white/70 rounded-tl-sm shadow-xs" />
              <div className="absolute top-0 right-0 w-7 h-7 border-t-2 border-r-2 border-white/70 rounded-tr-sm shadow-xs" />
              <div className="absolute bottom-0 left-0 w-7 h-7 border-b-2 border-l-2 border-white/70 rounded-bl-sm shadow-xs" />
              <div className="absolute bottom-0 right-0 w-7 h-7 border-b-2 border-r-2 border-white/70 rounded-br-sm shadow-xs" />
            </div>

            {/* Floating Top HUD Bar */}
            <div className="relative z-20 w-full flex items-center justify-between gap-2 p-2 sm:p-2.5 rounded-xl bg-white/90 backdrop-blur-md border-2 border-[#233958] shadow-[3px_3px_0_#233958]">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-800 font-mono text-[11px] font-black">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                  <span>CEK HASIL FOTO</span>
                </span>
                <span className="text-xs font-black text-[#233958] hidden sm:inline">
                  Slot #{currentSlotIndex + 1} dari {getBoothLayout(layoutId).shots} Selesai!
                </span>
              </div>

              {/* Dynamic Prompt */}
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFCF36] border border-[#233958] text-[#233958] text-[11px] font-bold shadow-2xs truncate max-w-[240px] sm:max-w-md">
                <Sparkles className="w-3.5 h-3.5 shrink-0 text-[#233958]" />
                <span className="truncate">
                  Apakah Anda dan teman-teman suka dengan pose ini?
                </span>
              </div>

              <div className="flex items-center gap-2">
                <div className="flex items-center gap-1 font-mono text-[11px] font-black text-amber-900 bg-amber-100 border border-amber-300 px-2.5 py-1 rounded-lg shrink-0" title="Otomatis lanjut jika tidak ada aksi">
                  <Clock className="w-3.5 h-3.5 text-amber-700 animate-pulse" />
                  <span>{reviewSecondsLeft}s</span>
                </div>

                {/* Step indicator */}
                <div className="flex items-center gap-1.5 font-mono font-black text-xs text-[#233958] bg-[#FFF5DC] px-2.5 py-1 rounded-lg border border-[#233958]/20 shrink-0">
                  <span>SLOT {currentSlotIndex + 1}/{getBoothLayout(layoutId).shots}</span>
                </div>
              </div>
            </div>

            {/* Floating Bottom Decision Action Deck */}
            <div className="relative z-20 w-full flex items-center justify-between gap-3 p-2.5 sm:p-3 rounded-2xl bg-white/90 backdrop-blur-md border-2 border-[#233958] shadow-[4px_4px_0_#233958]">
              {/* Retake Button (Red Accent) */}
              <button
                type="button"
                onClick={handleRetakeModel2Shot}
                className="group flex items-center gap-2 px-5 sm:px-7 py-3 rounded-xl border-2 border-red-500 bg-red-50 hover:bg-red-100 active:scale-95 text-red-600 font-black text-xs sm:text-sm uppercase tracking-wider transition-all shadow-[2px_2px_0_#ef4444]"
                title="Ambil ulang foto ini (Hotkey: R)"
              >
                <RotateCw className="w-4 h-4 group-hover:rotate-180 transition-transform duration-300" />
                <span>Foto Ulang</span>
                <span className="hidden sm:inline-block text-[10px] font-mono font-bold bg-white border border-red-300 px-1.5 py-0.5 rounded ml-1">
                  R
                </span>
              </button>

              {/* Informative text */}
              <span className="text-[11px] font-bold text-[#233958]/80 hidden md:inline text-center">
                Pilih <strong>Foto Ulang</strong> untuk ganti gaya, atau <strong>Gunakan Foto</strong> untuk lanjut.
              </span>

              {/* Accept Button (Hero Arcade Button) */}
              <button
                type="button"
                onClick={handleAcceptModel2Shot}
                className="group relative flex items-center gap-2.5 sm:gap-3 px-6 sm:px-9 py-3 sm:py-3.5 rounded-full bg-gradient-to-b from-[#233958] to-[#17273d] hover:from-[#1a2b40] hover:to-[#101b2a] active:scale-95 text-white font-black text-xs sm:text-sm uppercase tracking-wider border-2 border-[#233958] shadow-[0_4px_0_#233958,0_8px_16px_rgba(35,57,88,0.35)] transition-all"
                title="Gunakan foto ini dan lanjut (Hotkey: Spasi atau Enter)"
              >
                <div className="w-6 h-6 rounded-full bg-emerald-500 text-white flex items-center justify-center group-hover:scale-110 transition-transform shadow-xs">
                  <Check className="w-3.5 h-3.5 stroke-[3]" />
                </div>
                <span>
                  {currentSlotIndex + 1 >= getBoothLayout(layoutId).shots
                    ? 'Gunakan Foto & Ke Desain Frame'
                    : 'Gunakan Foto & Lanjut'}
                </span>
                <span className="hidden sm:inline-block text-[10px] font-mono font-bold bg-white/20 border border-white/40 px-1.5 py-0.5 rounded">
                  SPASI ↵
                </span>
              </button>
            </div>
          </div>

          {/* Side Filmstrip Live Progress Preview with Active Pending Photo Preview */}
          <div className="w-48 lg:w-56 shrink-0 h-full bg-[#FFCF36] border-2 sm:border-3 border-[#233958] shadow-[6px_6px_0_#233958] rounded-2xl p-3 flex flex-col justify-between hidden md:flex min-h-0 overflow-hidden">
            <div className="flex flex-col flex-1 min-h-0">
              <div className="flex items-center justify-between pb-2 border-b-2 border-[#233958] mb-2 shrink-0">
                <span className="font-mono text-[11px] font-black uppercase text-[#233958] tracking-wider">
                  FILMSTRIP ✦ {getBoothLayout(layoutId).shots} CUT
                </span>
                <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white text-[#233958] border border-[#233958]">
                  {capturedTakes.length + 1}/{getBoothLayout(layoutId).shots}
                </span>
              </div>

              <div className="flex-1 min-h-0 flex flex-col justify-between gap-1.5 py-1">
                {Array.from({ length: getBoothLayout(layoutId).shots }).map((_, idx) => {
                  const isTaken = idx < capturedTakes.length;
                  const isCurrentReview = idx === currentSlotIndex;
                  const photo = isTaken ? capturedTakes[idx] : (isCurrentReview ? model2PendingTake : null);
                  const pose = DEFAULT_POSE_GUIDANCE[idx % DEFAULT_POSE_GUIDANCE.length] || `Pose ${idx + 1}`;

                  return (
                    <div
                      key={idx}
                      className={`flex-1 min-h-0 rounded-lg overflow-hidden border-2 transition-all relative flex flex-col items-center justify-center ${
                        isCurrentReview
                          ? 'border-[#233958] bg-white ring-2 ring-emerald-500 shadow-md'
                          : photo
                          ? 'border-[#233958] bg-white shadow-xs'
                          : 'border-dashed border-[#233958]/40 bg-white/35 text-[#233958]/50'
                      }`}
                    >
                      {photo ? (
                        <>
                          <img
                            src={photo}
                            alt={`Slot ${idx + 1}`}
                            className="w-full h-full object-cover"
                          />
                          {isCurrentReview ? (
                            <span className="absolute bottom-1 right-1 px-1.5 py-0.5 rounded-full bg-emerald-600 text-white flex items-center gap-0.5 text-[8px] font-black tracking-wider uppercase shadow-xs">
                              <Check className="w-2.5 h-2.5 stroke-[3]" />
                              <span>Baru</span>
                            </span>
                          ) : (
                            <span className="absolute bottom-1 right-1 w-4 h-4 rounded-full bg-emerald-500 text-white flex items-center justify-center text-[9px] font-bold shadow-xs">
                              ✓
                            </span>
                          )}
                          <span className="absolute top-1 left-1 px-1 py-0.5 rounded bg-black/60 text-white text-[8px] font-mono font-bold">
                            #{idx + 1}
                          </span>
                        </>
                      ) : (
                        <div className="text-center p-1">
                          <span className="text-[10px] font-mono font-black uppercase text-[#233958]/60 block">
                            SLOT #{idx + 1}
                          </span>
                          <span className="text-[9px] text-[#233958]/70 block truncate max-w-[130px]">
                            {pose.split('/')[0]}
                          </span>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Filmstrip Footer */}
            <div className="pt-2 border-t-2 border-[#233958] text-center shrink-0">
              <span className="block font-black text-xs text-[#233958] tracking-widest uppercase">
                POWERPLAY 3.0
              </span>
              <span className="block font-mono text-[9px] text-[#233958]/70">
                CAM. PHOTO CLUB
              </span>
            </div>
          </div>
        </main>
      )}

      {/* ======================================================== */}
      {/* 5. STYLING & CURATION SCREEN                             */}
      {/* ======================================================== */}
      {step === 'styling' && (
        <main
          style={{ display: 'flex', flexDirection: 'row' }}
          className="flex-1 w-full min-h-0 p-3 sm:p-5 gap-4 sm:gap-6 items-stretch justify-center overflow-hidden animate-in fade-in duration-200"
        >
          
          {/* Left: Frame Preview (Physical Print Simulation) */}
          <div className="flex-1 min-w-0 h-full flex flex-col items-center justify-between bg-[#F8FAFC] border-2 sm:border-3 border-[#233958] shadow-[6px_6px_0_#233958] rounded-2xl p-4 overflow-hidden">
            <div className="w-full flex items-center justify-between pb-2 border-b-2 border-[#233958]/15 shrink-0">
              <div className="flex items-center gap-1.5 bg-[#FFF5DC] p-1 rounded-lg border border-[#233958]">
                <button
                  type="button"
                  onClick={() => setIsLivePreview(false)}
                  className={`px-2.5 py-1 rounded text-[11px] font-mono font-black uppercase transition-all ${
                    !isLivePreview
                      ? 'bg-[#233958] text-[#FFCF36] shadow-xs'
                      : 'text-[#233958] hover:bg-white/60'
                  }`}
                >
                  ✦ Strip Cetak
                </button>
                {(animatedVideoUrl || animatedGifUrl) && (
                  <button
                    type="button"
                    onClick={() => setIsLivePreview(true)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-mono font-black uppercase transition-all ${
                      isLivePreview
                        ? 'bg-[#233958] text-[#FFCF36] shadow-xs'
                        : 'text-[#233958] hover:bg-white/60'
                    }`}
                  >
                    <Film className="w-3 h-3 text-[#FFCF36]" />
                    <span>Strip Gerak (30 FPS)</span>
                    <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                  </button>
                )}
              </div>
              <span className="text-[11px] font-mono font-bold text-red-600 bg-red-50 border border-red-200 px-2.5 py-0.5 rounded-lg flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 animate-pulse" />
                <span>Sisa waktu: {phaseSecondsLeft}s</span>
              </span>
            </div>

            <div className="flex-1 w-full min-h-0 flex items-center justify-center py-2">
              {isLivePreview && (animatedVideoUrl || animatedGifUrl) ? (
                animatedVideoUrl ? (
                  <video
                    src={animatedVideoUrl}
                    autoPlay
                    loop
                    muted
                    playsInline
                    className="max-h-full max-w-full w-auto object-contain drop-shadow-[0_16px_36px_rgba(35,57,88,0.28)] rounded-sm"
                  />
                ) : (
                  <img
                    src={animatedGifUrl!}
                    alt="Animated Strip"
                    className="max-h-full max-w-full w-auto object-contain drop-shadow-[0_16px_36px_rgba(35,57,88,0.28)] rounded-sm"
                  />
                )
              ) : finalStripUrl ? (
                <img
                  src={finalStripUrl}
                  alt="Strip Frame"
                  className="max-h-full max-w-full w-auto object-contain drop-shadow-[0_16px_36px_rgba(35,57,88,0.28)]"
                />
              ) : (
                <div className="flex flex-col items-center justify-center text-gray-400 gap-2">
                  <RefreshCw className="w-6 h-6 animate-spin text-[#233958]" />
                  <span className="text-xs font-bold">Menyiapkan strip foto...</span>
                </div>
              )}
            </div>

            <div className="w-full pt-2 border-t-2 border-[#233958]/15 text-center shrink-0">
              <span className="text-[11px] font-mono text-[#233958]/70">
                Resolusi cetak 300 DPI · Siap dicetak langsung
              </span>
            </div>
          </div>

          {/* Right: Customization Controls */}
          <div className="w-full lg:w-[460px] shrink-0 bg-white border-2 sm:border-3 border-[#233958] shadow-[6px_6px_0_#233958] rounded-2xl p-4 sm:p-5 flex flex-col justify-between overflow-y-auto max-h-full space-y-4">
            <div>
              <div className="border-b-2 border-[#233958]/15 pb-3 flex items-center justify-between mb-4">
                <div>
                  <h3 className="text-base font-black text-[#233958] tracking-tight">Pilih Gaya & Frame</h3>
                  <p className="text-xs text-gray-500">Sesuaikan tema bingkai dan efek warna foto</p>
                </div>
                <button
                  onClick={finalizeAndGenerateQR}
                  disabled={finalizing}
                  className="px-5 py-2.5 rounded-xl bg-[#233958] hover:bg-[#1a2b40] text-white text-xs font-black uppercase tracking-wider shadow-[3px_3px_0_#233958] transition-all flex items-center gap-1.5 disabled:opacity-50"
                >
                  <QrCode className="w-4 h-4" />
                  <span>{finalizing ? 'Menyimpan…' : 'Selesai & QR'}</span>
                </button>
              </div>

              {/* Layout Options */}
              <div className="mb-4">
                <label className="block text-xs font-black text-[#233958] mb-2 uppercase tracking-wide">
                  Tata Letak (Layout)
                </label>
                <div className="grid grid-cols-2 gap-2.5">
                  {BOOTH_LAYOUTS.slice(0, 4).map((l) => {
                    const isSelected = layoutId === l.id;
                    return (
                      <button
                        key={l.id}
                        onClick={() => {
                          setLayoutId(l.id);
                          videoRenderedLayoutRef.current = null;
                          gifRenderedLayoutRef.current = null;
                          setAnimatedVideoBase64(null);
                          setAnimatedVideoUrl(null);
                          renderStripWith({ layout: l.id });
                        }}
                        className={`p-2.5 rounded-xl border-2 text-left transition-all flex items-center gap-2.5 ${
                          isSelected
                            ? 'bg-[#233958] text-white border-[#233958] shadow-[2px_2px_0_#233958]'
                            : 'bg-white border-[#233958]/20 hover:border-[#233958] text-[#233958]'
                        }`}
                      >
                        {/* Miniature Layout Wireframe Asset */}
                        <div
                          className={`shrink-0 rounded flex items-center justify-center p-1 border transition-colors ${
                            l.id === 'wide-3'
                              ? 'w-10 h-7 flex-row gap-0.5'
                              : l.id === 'grid-4'
                              ? 'w-7 h-8 grid grid-cols-2 gap-0.5'
                              : 'w-6 h-10 flex-col gap-0.5'
                          } ${
                            isSelected
                              ? 'bg-white/10 border-white/40'
                              : 'bg-[#233958]/5 border-[#233958]/20'
                          }`}
                        >
                          {l.id === 'wide-3' ? (
                            <>
                              <span className={`h-full w-2 rounded-xs ${isSelected ? 'bg-white' : 'bg-[#233958]/40'}`} />
                              <span className={`h-full w-2 rounded-xs ${isSelected ? 'bg-white' : 'bg-[#233958]/40'}`} />
                              <span className={`h-full w-2 rounded-xs ${isSelected ? 'bg-white' : 'bg-[#233958]/40'}`} />
                            </>
                          ) : l.id === 'grid-4' ? (
                            <>
                              <span className={`h-2.5 w-full rounded-xs ${isSelected ? 'bg-white' : 'bg-[#233958]/40'}`} />
                              <span className={`h-2.5 w-full rounded-xs ${isSelected ? 'bg-white' : 'bg-[#233958]/40'}`} />
                              <span className={`h-2.5 w-full rounded-xs ${isSelected ? 'bg-white' : 'bg-[#233958]/40'}`} />
                              <span className={`h-2.5 w-full rounded-xs ${isSelected ? 'bg-white' : 'bg-[#233958]/40'}`} />
                            </>
                          ) : (
                            <>
                              <span className={`h-1.5 w-full rounded-xs ${isSelected ? 'bg-white' : 'bg-[#233958]/40'}`} />
                              <span className={`h-1.5 w-full rounded-xs ${isSelected ? 'bg-white' : 'bg-[#233958]/40'}`} />
                              <span className={`h-1.5 w-full rounded-xs ${isSelected ? 'bg-white' : 'bg-[#233958]/40'}`} />
                              <span className={`h-1.5 w-full rounded-xs ${isSelected ? 'bg-white' : 'bg-[#233958]/40'}`} />
                            </>
                          )}
                        </div>

                        {/* Name and Tag */}
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <span className="font-black text-xs truncate leading-tight">{l.name}</span>
                            {isSelected && <Check className="w-3.5 h-3.5 text-[#FFCF36] shrink-0 ml-1" />}
                          </div>
                          <span className={`text-[10px] font-mono leading-tight ${isSelected ? 'text-[#FFCF36]' : 'text-gray-500'}`}>
                            {l.shots} Foto
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Frame Styles */}
              <div className="mb-4">
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-black text-[#233958] uppercase tracking-wide">
                    Warna & Tema Bingkai
                  </label>
                  <span className="text-[11px] font-mono font-bold text-[#5076AE]">
                    {BOOTH_STYLES.find((s) => s.id === styleId)?.name || 'Soft blue'}
                  </span>
                </div>
                <div className="grid grid-cols-4 gap-2">
                  {BOOTH_STYLES.slice(0, 8).map((s) => {
                    const isSelected = styleId === s.id;
                    return (
                      <button
                        key={s.id}
                        onClick={() => {
                          setStyleId(s.id);
                          videoRenderedStyleRef.current = null;
                          gifRenderedStyleRef.current = null;
                          setAnimatedVideoBase64(null);
                          setAnimatedVideoUrl(null);
                          renderStripWith({ style: s.id });
                        }}
                        className={`p-2 rounded-xl border-2 transition-all flex flex-col items-center justify-between gap-1 text-center relative overflow-hidden ${
                          isSelected
                            ? 'border-[#233958] bg-[#FFCF36] text-[#233958] shadow-[2px_2px_0_#233958]'
                            : 'border-[#233958]/20 bg-white hover:border-[#233958]/50 text-[#233958]'
                        }`}
                      >
                        {/* Swatch Preview Bar */}
                        <div
                          className="w-full h-3 rounded-md border flex items-center justify-center gap-0.5 px-0.5"
                          style={{
                            backgroundColor: s.palette.bg,
                            borderColor: s.palette.border,
                          }}
                        >
                          <span
                            className="w-1.5 h-1.5 rounded-full"
                            style={{ backgroundColor: s.palette.text }}
                          />
                        </div>

                        {/* Style Name */}
                        <span className="text-[10px] font-bold truncate max-w-full leading-tight">
                          {s.name}
                        </span>

                        {/* Mini Category Badge */}
                        <span
                          className={`text-[8px] font-mono uppercase px-1 py-0.2 rounded leading-tight ${
                            isSelected ? 'bg-[#233958] text-white' : 'bg-gray-100 text-gray-500'
                          }`}
                        >
                          {s.category}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Filters */}
              <div className="mb-4">
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-black text-[#233958] uppercase tracking-wide">
                    Filter Efek Tone
                  </label>
                  <span className="text-[11px] font-mono font-bold text-[#AD294F]">
                    {PHOTOBOOTH_FILTERS.find((f) => f.id === filterType)?.name || 'Original'}
                  </span>
                </div>
                <div className="grid grid-cols-3 gap-2">
                  {PHOTOBOOTH_FILTERS.map((f) => {
                    const isSelected = filterType === f.id;
                    // Visual Tone Swatch Gradients
                    const gradientMap: Record<string, string> = {
                      normal: 'from-sky-400 via-amber-300 to-rose-400',
                      bw: 'from-neutral-900 via-neutral-600 to-neutral-200',
                      vintage: 'from-[#3b1d08] via-[#8c5a28] to-[#f3cf88]',
                      pastel: 'from-[#fca5a5] via-[#f5d0fe] to-[#93c5fd]',
                      kglow: 'from-[#f43f5e] via-[#fb7185] to-[#ffe4e6]',
                      chill: 'from-[#0c4a6e] via-[#0284c7] to-[#7dd3fc]',
                    };
                    const grad = gradientMap[f.id] || 'from-gray-400 to-gray-600';

                    return (
                      <button
                        key={f.id}
                        onClick={() => {
                          setFilterType(f.id);
                          videoRenderedFilterRef.current = null;
                          gifRenderedFilterRef.current = null;
                          setAnimatedVideoBase64(null);
                          setAnimatedVideoUrl(null);
                          setOriginalVideoBase64(null);
                          renderStripWith({ filter: f.id });
                        }}
                        className={`p-2 rounded-xl border-2 text-center transition-all flex flex-col items-center justify-center gap-1 relative ${
                          isSelected
                            ? 'bg-[#233958] text-white border-[#233958] shadow-[2px_2px_0_#233958]'
                            : 'bg-white border-[#233958]/20 hover:border-[#233958] text-[#233958]'
                        }`}
                      >
                        {/* Tone Swatch Asset */}
                        <div className="relative">
                          <div
                            className={`w-7 h-7 rounded-full bg-gradient-to-tr ${grad} border border-white/60 shadow-xs flex items-center justify-center`}
                          >
                            <Sparkles className={`w-3.5 h-3.5 ${isSelected ? 'text-white' : 'text-white/90'}`} />
                          </div>
                          {isSelected && (
                            <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#FFCF36] text-[#233958] flex items-center justify-center">
                              <Check className="w-2.5 h-2.5 stroke-[3]" />
                            </span>
                          )}
                        </div>

                        <span className="font-black text-[11px] leading-tight">{f.name}</span>
                        <span
                          className={`text-[8.5px] truncate max-w-[105px] leading-tight ${
                            isSelected ? 'text-white/80' : 'text-gray-500'
                          }`}
                        >
                          {f.desc}
                        </span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Mode Gerak Strip Video (Boomerang vs Loop Alami) */}
              <div className="mb-4">
                <div className="flex items-center justify-between mb-2">
                  <label className="block text-xs font-black text-[#233958] uppercase tracking-wide">
                    Gerak Video Strip
                  </label>
                  <span className="text-[11px] font-mono font-bold text-[#233958]/70">
                    {loopMode === 'boomerang' ? '🪃 Boomerang (Maju-Mundur)' : '🔄 Loop Alami (Maju)'}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setLoopMode('natural');
                      videoRenderedFilterRef.current = null;
                      setAnimatedVideoBase64(null);
                      setAnimatedVideoUrl(null);
                      renderStripWith({});
                    }}
                    className={`py-2 px-3 rounded-xl border-2 text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                      loopMode === 'natural'
                        ? 'bg-[#233958] text-[#FFCF36] border-[#233958] shadow-[2px_2px_0_#233958]'
                        : 'bg-white text-[#233958] border-[#233958]/20 hover:border-[#233958]'
                    }`}
                  >
                    <span>🔄 Loop Alami</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLoopMode('boomerang');
                      videoRenderedFilterRef.current = null;
                      setAnimatedVideoBase64(null);
                      setAnimatedVideoUrl(null);
                      renderStripWith({});
                    }}
                    className={`py-2 px-3 rounded-xl border-2 text-xs font-black transition-all flex items-center justify-center gap-1.5 ${
                      loopMode === 'boomerang'
                        ? 'bg-[#233958] text-[#FFCF36] border-[#233958] shadow-[2px_2px_0_#233958]'
                        : 'bg-white text-[#233958] border-[#233958]/20 hover:border-[#233958]'
                    }`}
                  >
                    <span>🪃 Boomerang</span>
                  </button>
                </div>
              </div>

              {/* Caption / Heading */}
              <div>
                <label className="block text-xs font-black text-[#233958] mb-1.5 uppercase tracking-wide">
                  Teks Kustom Header Strip
                </label>
                <input
                  type="text"
                  maxLength={30}
                  value={customCaption}
                  onChange={(e) => {
                    const val = e.target.value;
                    setCustomCaption(val);
                    renderStripWith({ caption: val });
                  }}
                  placeholder="POWERPLAY 3.0"
                  className="w-full px-3 py-2 rounded-xl border-2 border-[#233958]/30 font-bold text-xs text-[#233958] bg-white focus:outline-none focus:border-[#233958]"
                />
              </div>
            </div>

            {/* Bottom Finalize CTA */}
            <div className="pt-3 border-t-2 border-[#233958]/15">
              <button
                onClick={finalizeAndGenerateQR}
                disabled={finalizing}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#233958] to-[#1e324d] hover:from-[#1a2b40] hover:to-[#162436] text-white text-xs font-black uppercase tracking-wider shadow-[3px_3px_0_#233958] transition-all flex items-center justify-center gap-2 disabled:opacity-50"
              >
                <QrCode className="w-4 h-4" />
                <span>{finalizing ? 'Menyimpan & Membuat QR…' : 'Cetak & Dapatkan QR Code'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

        </main>
      )}

      {/* ======================================================== */}
      {/* 6. COMPLETE / DELIVERY SCREEN (ONLY PRINT + QR CODE)     */}
      {/* ======================================================== */}
      {step === 'complete' && qrResult && (
        <main className="flex-1 w-full min-h-0 overflow-y-auto flex flex-col items-center justify-center p-4 sm:p-6 animate-in fade-in duration-200">
          <div className="max-w-4xl w-full bg-white rounded-2xl border-2 sm:border-3 border-[#233958] p-6 sm:p-8 shadow-[6px_6px_0_#233958] flex flex-col items-center text-center">
            
            <h2 className="text-2xl sm:text-3xl font-black text-[#233958] tracking-tight uppercase">
              Foto Anda Siap Diambil! 📸
            </h2>
            <p className="text-xs sm:text-sm text-gray-600 mt-1 max-w-lg leading-relaxed">
              Pindai kode QR dengan kamera smartphone Anda untuk mengakses dan menyimpan foto digital secara langsung.
            </p>

            {/* Delivery Card: QR on Left, Strip on Right */}
            <div className="mt-6 w-full grid grid-cols-1 md:grid-cols-2 gap-8 items-center bg-[#F3F7FC] p-6 rounded-xl border-2 border-[#233958]/20">
              
              {/* QR Code Presentation (Local SVG/DataURL) */}
              <div className="flex flex-col items-center">
                <a
                  href={qrResult.claimUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="p-4 bg-white rounded-xl border-2 border-[#233958] shadow-[4px_4px_0_#233958] hover:shadow-[6px_6px_0_#233958] hover:translate-y-[-1px] transition-all flex items-center justify-center cursor-pointer group"
                  title="Klik untuk membuka tautan klaim di tab baru"
                >
                  <LocalQRCode
                    value={
                      qrResult.claimUrl.startsWith('http')
                        ? qrResult.claimUrl
                        : `${(process.env.NEXT_PUBLIC_CLIENT_CLAIM_URL || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/$/, '')}${qrResult.claimUrl}`
                    }
                    size={220}
                  />
                </a>
                <span className="mt-3 px-3 py-1 rounded-full bg-[#233958] text-white text-[10px] font-mono font-bold uppercase tracking-wider">
                  Scan dengan Kamera HP
                </span>
                <div className="mt-2.5 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowZoomQr(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#233958] bg-white hover:bg-[#FFF5DC] text-[#233958] text-[11px] font-mono font-bold transition-all shadow-xs cursor-pointer"
                  >
                    <ZoomIn className="w-3.5 h-3.5 text-[#5076AE]" />
                    <span>Perbesar QR</span>
                  </button>
                  <a
                    href={qrResult.claimUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg border border-[#233958] bg-[#FFCF36] hover:bg-[#f5c123] text-[#233958] text-[11px] font-mono font-black uppercase tracking-wider transition-all shadow-xs"
                  >
                    <span>Buka Tautan ↗</span>
                  </a>
                </div>
              </div>

              {/* Final Strip Preview */}
              <div className="flex flex-col items-center">
                {finalStripUrl && (
                  <img
                    src={finalStripUrl}
                    alt="Final Strip"
                    className="max-h-60 w-auto object-contain drop-shadow-[0_8px_20px_rgba(35,57,88,0.25)] rounded-sm"
                  />
                )}
                <span className="font-mono text-[11px] text-gray-500 font-bold mt-2">
                  Session ID: {qrResult.sessionId}
                </span>
              </div>
            </div>

            {/* Print Toast Notification */}
            {printToast && (
              <div className="mt-4 p-3 rounded-xl bg-indigo-50 border-2 border-indigo-200 text-indigo-900 text-xs font-bold flex items-center gap-2">
                <Printer className="w-4 h-4 text-indigo-600" />
                <span>{printToast}</span>
              </div>
            )}

            {/* Bottom Delivery Actions (ONLY PRINT + NEXT VISITOR) */}
            <div className="mt-6 w-full flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t-2 border-[#233958]/15">
              <div className="flex items-center gap-2 text-xs font-mono font-bold text-gray-600">
                <Clock className="w-4 h-4 text-red-500 animate-pulse" />
                <span>Reset otomatis dalam:</span>
                <span className="text-red-600 font-black text-sm">{autoResetSeconds}s</span>
              </div>

              <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                {/* Printer Status Badge */}
                <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 border-2 border-emerald-300 text-emerald-800 text-[11px] font-mono font-bold">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>Printer Siap</span>
                </span>

                {/* PHYSICAL PRINT BUTTON ONLY */}
                <button
                  type="button"
                  onClick={handlePrintSilent}
                  disabled={isPrinting}
                  className="w-full sm:w-auto px-5 py-3 rounded-xl bg-[#5076AE] hover:bg-[#3f6091] text-white text-xs font-black uppercase tracking-wider shadow-[3px_3px_0_#233958] border-2 border-[#233958] transition-all flex items-center justify-center gap-2"
                >
                  <Printer className="w-4 h-4" />
                  <span>{isPrinting ? 'Mencetak…' : `Cetak Fisik (${boothSettings.printerCopies || 1} Lembar)`}</span>
                </button>

                {/* ADMIN PIN-PROTECTED REPRINT BUTTON */}
                <button
                  type="button"
                  onClick={() => {
                    const pin = prompt('Masukkan PIN Admin untuk Cetak Ulang:');
                    if (pin === (boothSettings.operatorPin || '1234')) {
                      handlePrintSilent();
                    } else if (pin !== null) {
                      alert('PIN Admin salah.');
                    }
                  }}
                  disabled={isPrinting}
                  className="px-3.5 py-3 rounded-xl bg-white hover:bg-gray-100 text-[#233958] text-[11px] font-bold uppercase tracking-wider border-2 border-[#233958]/30 transition-all flex items-center justify-center gap-1.5"
                  title="Cetak Ulang dengan Otorisasi Admin"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#233958]" />
                  <span>Cetak Ulang</span>
                </button>

                {/* NEXT VISITOR CTA */}
                <button
                  type="button"
                  onClick={resetToIdle}
                  className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#233958] hover:bg-[#1a2b40] text-white text-xs font-black uppercase tracking-wider shadow-[3px_3px_0_#233958] border-2 border-[#233958] transition-all flex items-center justify-center gap-2"
                >
                  <span>Pengunjung Berikutnya / Selesai</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

          </div>
        </main>
      )}

      {/* Full-Screen Stage Loading Modal during Finalization */}
      {finalizing && (
        <div className="fixed inset-0 z-50 bg-[#1A2634]/85 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-300">
          <div className="bg-[#FFFDF7] border-3 border-[#233958] rounded-3xl p-7 sm:p-9 max-w-md w-full shadow-[8px_8px_0_#233958] flex flex-col items-center text-center relative">
            {/* Animated Camera / Reel Icon */}
            <div className="relative mb-5">
              <div className="w-16 h-16 rounded-2xl bg-[#233958] text-[#FFCF36] flex items-center justify-center shadow-md animate-bounce">
                <Camera className="w-8 h-8" />
              </div>
              <span className="absolute -top-1 -right-1 flex h-4 w-4">
                <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-[#FFCF36] opacity-75"></span>
                <span className="relative inline-flex rounded-full h-4 w-4 bg-[#FFCF36]"></span>
              </span>
            </div>

            {/* Stage Title & Subtitle */}
            <h3 className="text-xl font-black text-[#233958] mb-1 font-serif tracking-tight">
              {finalizeStepTitle}
            </h3>
            <p className="text-xs text-gray-600 mb-5 min-h-[36px] flex items-center justify-center font-medium">
              {finalizeStepDetail}
            </p>

            {/* Progress Bar */}
            <div className="w-full bg-gray-200 rounded-full h-3.5 border-2 border-[#233958] overflow-hidden p-0.5 mb-2.5">
              <div
                className="bg-gradient-to-r from-[#FFCF36] via-[#5076AE] to-[#233958] h-full rounded-full transition-all duration-300"
                style={{ width: `${finalizeProgress}%` }}
              />
            </div>

            <div className="w-full flex justify-between text-[11px] font-mono font-bold text-[#233958]/70 mb-4">
              <span>Tahap {finalizeStepNum} dari 4</span>
              <span>{finalizeProgress}% Selesai</span>
            </div>

            {/* Live Step Badge */}
            <div className="px-4 py-1.5 rounded-full bg-[#EBF3FC] border border-[#233958]/20 text-[11px] font-bold text-[#233958] flex items-center gap-2">
              <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
              <span>{finalizeStepBadge}</span>
            </div>

            <p className="mt-4 text-[11px] text-gray-400 font-mono">
              Mohon tunggu sejenak, hasil cetak & QR code segera tampil.
            </p>
          </div>
        </div>
      )}

      {/* Zoomed QR Code Modal */}
      {showZoomQr && qrResult && (
        <div
          onClick={() => setShowZoomQr(false)}
          className="fixed inset-0 z-50 bg-black/85 backdrop-blur-md flex flex-col items-center justify-center p-6 animate-in fade-in duration-200 cursor-pointer"
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="bg-white p-7 sm:p-9 rounded-3xl border-3 border-[#233958] shadow-[10px_10px_0_#233958] flex flex-col items-center max-w-sm w-full text-center relative cursor-default"
          >
            <button
              onClick={() => setShowZoomQr(false)}
              className="absolute top-3.5 right-3.5 p-1.5 rounded-full hover:bg-gray-100 text-gray-500 transition-colors"
              title="Tutup"
            >
              <X className="w-5 h-5" />
            </button>

            <span className="px-3 py-1 rounded-full bg-[#FFCF36] text-[#233958] text-[10px] font-mono font-black uppercase tracking-wider mb-4 border border-[#233958]">
              Scan dengan Kamera Smartphone
            </span>

            <div className="p-3 bg-white rounded-2xl border-2 border-[#233958] shadow-[4px_4px_0_#233958]">
              <LocalQRCode
                value={
                  qrResult.claimUrl.startsWith('http')
                    ? qrResult.claimUrl
                    : `${(process.env.NEXT_PUBLIC_CLIENT_CLAIM_URL || (typeof window !== 'undefined' ? window.location.origin : '')).replace(/\/$/, '')}${qrResult.claimUrl}`
                }
                size={260}
              />
            </div>

            <p className="text-xs font-bold text-[#233958]/80 mt-4 leading-relaxed">
              Arahkan kamera smartphone Anda ke kode QR di atas untuk membuka galeri foto & video strip Anda.
            </p>

            <button
              onClick={() => setShowZoomQr(false)}
              className="mt-5 w-full py-2.5 rounded-xl border-2 border-[#233958] bg-[#233958] text-white text-xs font-black uppercase tracking-wider shadow-[2px_2px_0_#233958] hover:bg-[#1a2b40] transition-all"
            >
              Tutup Pratinjau QR
            </button>
          </div>
        </div>
      )}

      {/* Admin Slide-Out Drawer */}
      <AdminBoothDrawer
        isOpen={isAdminDrawerOpen}
        onClose={() => setIsAdminDrawerOpen(false)}
        onSettingsUpdated={(newSettings) => setBoothSettings(newSettings)}
      />

      {/* Cancel Confirmation Dialog */}
      <BoothCancelDialog
        isOpen={showCancelDialog}
        onKeepShooting={() => setShowCancelDialog(false)}
        onConfirmCancel={resetToIdle}
      />
    </div>
  );
}
