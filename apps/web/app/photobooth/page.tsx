'use client';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useLanguage } from '../../components/LanguageProvider';
import LanguageSwitcher from '../../components/LanguageSwitcher';
import { useRouter } from 'next/navigation';
import {
  Camera, Clock, ArrowRight, ArrowLeft, ShieldCheck, Check,
  Palette, Sliders, Type, RotateCw, Play, QrCode, Copy, Printer,
  Settings, Lock, RefreshCw, AlertCircle, X, Layers, Film, Sparkles
} from 'lucide-react';
import confetti from 'canvas-confetti';

import {
  startBoothSession,
  finalizeBoothSession,
  getBoothSettings,
  recordPrintJob,
  BoothSettingsData,
  BoothFinalizeResponse
} from '../../lib/api';
import {
  BOOTH_STYLES,
  BOOTH_LAYOUTS,
  BoothStyleId,
  BoothLayout,
  getBoothLayout,
  getBoothStyle,
  DEFAULT_POSE_GUIDANCE
} from '../../lib/photobooth/designs';
import { renderPhotoStrip } from '../../lib/photobooth/render';
import { recordLivePhotoTake, cleanupLivePhotoTakes, LivePhotoTake } from '../../lib/photobooth/livePhotoRecorder';
import { renderAnimatedStripGif, createAnimatedStripPlayer, AnimatedFrameSlot } from '../../lib/photobooth/animatedFrameRenderer';
import LocalQRCode from '../../components/LocalQRCode';
import AdminBoothDrawer from '../../components/AdminBoothDrawer';
import BoothCancelDialog from '../../components/BoothCancelDialog';

export default function DedicatedPhotoboothPage() {
  const router = useRouter();
  const { language } = useLanguage();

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
  const countdownTimerRef = useRef<any>(null);

  // Takes & Assets
  const [capturedTakes, setCapturedTakes] = useState<string[]>([]);
  const [liveTakes, setLiveTakes] = useState<LivePhotoTake[]>([]);
  const [currentSlotIndex, setCurrentSlotIndex] = useState(0);
  const [model2PendingTake, setModel2PendingTake] = useState<string | null>(null);

  // Customization
  const [layoutId, setLayoutId] = useState<BoothLayout>('4-cut');
  const [styleId, setStyleId] = useState<BoothStyleId>('signature');
  const [filterType, setFilterType] = useState<string>('normal');
  const [customCaption, setCustomCaption] = useState('POWERPLAY 3.0');
  const [finalStripUrl, setFinalStripUrl] = useState<string | null>(null);
  const [animatedGifUrl, setAnimatedGifUrl] = useState<string | null>(null);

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
  const [qrResult, setQrResult] = useState<BoothFinalizeResponse | null>(null);

  // Printing State
  const [isPrinting, setIsPrinting] = useState(false);
  const [printToast, setPrintToast] = useState<string | null>(null);

  // Cancel Dialog
  const [showCancelDialog, setShowCancelDialog] = useState(false);

  // 1. Fetch active settings on mount
  useEffect(() => {
    getBoothSettings()
      .then((s) => {
        setBoothSettings(s);
        setLayoutId(s.defaultLayout as BoothLayout);
        setStyleId(s.defaultStyle as BoothStyleId);
      })
      .catch(() => {});
  }, []);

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
          width: { ideal: 1920, min: 1280 },
          height: { ideal: 1080, min: 720 },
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

      // Shutter Trigger (Spacebar or F12)
      if ((e.code === 'Space' || e.key === 'F12') && !e.repeat) {
        if (step === 'capturing') {
          e.preventDefault();
          startCountdownAndShoot();
        }
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [step, isCapturingShot, boothSettings.mode, countdown, useCountdown]);

  // Hook into Electron window.kioskBridge if in Native mode
  useEffect(() => {
    if (typeof window !== 'undefined') {
      const bridge = (window as any).kioskBridge;
      if (bridge?.onHardwareTrigger) {
        const unsub = bridge.onHardwareTrigger(() => {
          if (step === 'capturing') {
            startCountdownAndShoot();
          }
        });
        return () => unsub?.();
      }
    }
  }, [step, isCapturingShot, countdown, useCountdown]);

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
    countdownTimerRef.current = setInterval(() => {
      count -= 1;
      if (count <= 0) {
        if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
        setCountdown(null);
        triggerShutter();
      } else {
        setCountdown(count);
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

    // Flash animation
    setIsFlashing(true);
    setTimeout(() => setIsFlashing(false), 200);

    const video = videoRef.current;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (ctx) {
      ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    }
    const stillDataUrl = canvas.toDataURL('image/jpeg', 0.95);

    // Record 1.5s live clip in background
    let liveTake: LivePhotoTake | null = null;
    try {
      liveTake = await recordLivePhotoTake(video, streamRef.current, {
        durationMs: 1500,
        sampleCount: 10,
      });
    } catch {}

    if (boothSettings.mode === 'MODEL_1') {
      // Model 1: Add to unlimited takes pool
      setCapturedTakes((prev) => [...prev, stillDataUrl]);
      if (liveTake) setLiveTakes((prev) => [...prev, liveTake!]);
      setIsCapturingShot(false);
    } else {
      // Model 2: Store pending take and show instant review card
      setModel2PendingTake(stillDataUrl);
      if (liveTake) setLiveTakes((prev) => [...prev, liveTake!]);
      setStep('review');
      setIsCapturingShot(false);
    }
  };

  // 5. Timer Controls
  useEffect(() => {
    if (step === 'capturing' || step === 'styling') {
      const timer = setInterval(() => {
        setPhaseSecondsLeft((prev) => {
          if (prev <= 1) {
            clearInterval(timer);
            handlePhaseTimeout();
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
      return () => clearInterval(timer);
    }
  }, [step]);

  const handlePhaseTimeout = () => {
    if (step === 'capturing') {
      finishCapturePhase();
    } else if (step === 'styling') {
      finalizeAndGenerateQR();
    }
  };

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
    cleanupLivePhotoTakes(liveTakes);
    setLiveTakes([]);
    setCurrentSlotIndex(0);
    setModel2PendingTake(null);
    setFinalStripUrl(null);
    setAnimatedGifUrl(null);

    // Call start session API
    try {
      const res = await startBoothSession({ mode: boothSettings.mode });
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
    if (autoBurstTimer.current) {
      clearInterval(autoBurstTimer.current);
      autoBurstTimer.current = null;
      setAutoBurstActive(false);
    }
    stopCamera();

    const shotsToUse = capturedTakes.length > 0 ? capturedTakes : ['/photos/studio/portrait.jpg'];
    renderStrip(shotsToUse);

    setStep('styling');
    setPhaseSecondsLeft(boothSettings.stylingDuration || 120);
  };

  // Render High-DPI Strip Canvas
  const renderStrip = async (photos: string[]) => {
    try {
      const layoutDef = getBoothLayout(layoutId);
      const filledPhotos = Array.from({ length: layoutDef.shots }, (_, i) => photos[i % photos.length]);

      const result = await renderPhotoStrip({
        shots: filledPhotos,
        layout: layoutId,
        style: styleId,
        filter: filterType,
        title: customCaption,
      });

      setFinalStripUrl(result.dataUrl);

      // Render Animated GIF if live takes exist
      if (liveTakes.length > 0) {
        const slots: AnimatedFrameSlot[] = filledPhotos.map((photo, i) => {
          const take = liveTakes[i % liveTakes.length];
          return {
            frames: take ? take.frames : [photo],
            stillUrl: photo,
          };
        });

        renderAnimatedStripGif({
          slots,
          layout: layoutId,
          style: styleId,
          title: customCaption,
        })
          .then((blob) => {
            const url = URL.createObjectURL(blob);
            setAnimatedGifUrl(url);
          })
          .catch(() => {});
      }
    } catch {}
  };

  // Finalize Session & Create QR
  const finalizeAndGenerateQR = async () => {
    if (finalizing) return;
    setFinalizing(true);

    try {
      if (!sessionId) throw new Error('Sesi belum tersedia. Mulai kembali dari halaman awal.');
      const activeSessionId = sessionId;
      const stripBase64 = finalStripUrl || '';

      const res = await finalizeBoothSession({
        sessionId: activeSessionId,
        eventId: sessionEventId,
        mode: boothSettings.mode,
        layout: layoutId,
        style: styleId,
        finalStripBase64: stripBase64,
        finalGifBase64: animatedGifUrl || undefined,
        rawTakes: capturedTakes.map((img, idx) => ({ index: idx, stillBase64: img })),
      });

      setQrResult(res);
      setStep('complete');
      setAutoResetSeconds(60);

      try {
        confetti({ particleCount: 100, spread: 70, origin: { y: 0.5 } });
      } catch {}
    } catch (err: any) {
      alert('Gagal menyelesaikan sesi: ' + err.message);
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
    cleanupLivePhotoTakes(liveTakes);
    setLiveTakes([]);
    setFinalStripUrl(null);
    setAnimatedGifUrl(null);
    setQrResult(null);
    setShowCancelDialog(false);
  };

  return (
    <div className="powerplay-booth text-[#223751] relative select-none">
      
      {/* Shutter Flash Animation */}
      {isFlashing && (
        <div className="fixed inset-0 z-50 bg-white pointer-events-none animate-out fade-out duration-200" />
      )}

      {/* Top Bar: Event Badge, Active Mode, and Secret Admin Lock */}
      <header className="px-6 py-4 flex items-center justify-between border-b border-[#223751]/10 bg-white shadow-2xs z-30">
        <div className="flex items-center gap-3">
          <span className="w-8 h-8 rounded bg-[#223751] text-white font-mono text-sm font-black flex items-center justify-center tracking-tighter">
            CAM.
          </span>
          <div>
            <h1 className="text-sm font-black tracking-tight uppercase">Powerplay 3.0 · Photobooth</h1>
            <span className="booth-header-note">{language === 'id' ? 'Jepret bareng. Simpan ceritanya.' : 'Strike a pose. Keep the story.'}</span>
          </div>
        </div>

        <div className="flex items-center gap-3">
          <LanguageSwitcher />
          {step !== 'idle' && step !== 'complete' && (
            <button
              onClick={() => setShowCancelDialog(true)}
              className="px-3.5 py-1.5 rounded-lg border-2 border-[#233958] bg-white text-[#233958] hover:bg-red-50 hover:text-red-600 hover:border-red-600 text-xs font-bold transition-all shadow-[2px_2px_0_#233958]"
            >
              Batalkan Sesi
            </button>
          )}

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
        <main className="booth-attract">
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
        <main className="flex-1 flex flex-col items-center justify-center p-6 animate-in fade-in duration-200">
          <div className="max-w-2xl w-full bg-white rounded-2xl border-2 border-[#233958] p-6 sm:p-8 shadow-[6px_6px_0_#233958] flex flex-col items-center">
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
            <div className="w-full aspect-[4/3] max-w-md bg-black rounded-xl overflow-hidden my-5 relative border-2 border-[#233958] shadow-inner">
              <video
                ref={attachVideoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover scale-x-[-1]"
              />
              <div className="absolute inset-0 border border-white/20 pointer-events-none flex items-center justify-center">
                <div className="w-2/5 h-3/5 border-2 border-white/40 rounded-full" />
              </div>
              <div className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-black/60 text-white text-[10px] font-mono font-bold">
                🔴 LIVE
              </div>
            </div>

            <div className="w-full bg-[#FFF5DC] p-4 rounded-xl border border-[#233958]/20 text-xs text-[#233958] leading-relaxed mb-5">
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
              className="w-full py-4 rounded-xl bg-[#233958] hover:bg-[#1a2b40] text-white text-sm font-black uppercase tracking-wider shadow-[3px_3px_0_#233958] transition-all flex items-center justify-center gap-2"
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
        <main className="flex-1 flex flex-col items-center justify-center p-3 sm:p-5 animate-in fade-in duration-200">
          <div className="w-full max-w-5xl flex flex-col lg:flex-row gap-5 items-stretch justify-center">
            
            {/* Viewfinder Main Console */}
            <div className="flex-1 bg-white border-2 border-[#233958] shadow-[6px_6px_0_#233958] rounded-2xl p-4 sm:p-5 flex flex-col justify-between">
              
              {/* Console Header Bar */}
              <div className="flex items-center justify-between pb-3 border-b-2 border-[#233958]/15 mb-3 gap-2">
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
                <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFCF36] border border-[#233958] text-[#233958] text-[11px] font-bold shadow-2xs truncate max-w-[220px] sm:max-w-xs">
                  <Sparkles className="w-3.5 h-3.5 shrink-0 text-[#233958]" />
                  <span className="truncate">
                    {DEFAULT_POSE_GUIDANCE[currentSlotIndex % DEFAULT_POSE_GUIDANCE.length]}
                  </span>
                </div>

                {/* Countdown Phase Timer */}
                <div className="flex items-center gap-1.5 font-mono font-black text-sm text-red-600 bg-red-50 px-2.5 py-1 rounded-lg border border-red-200 shrink-0">
                  <Clock className="w-4 h-4 animate-pulse" />
                  <span>{phaseSecondsLeft}s</span>
                </div>
              </div>

              {/* Viewfinder Camera Frame */}
              <div className="relative w-full aspect-[4/3] max-h-[58vh] bg-black rounded-xl overflow-hidden border-2 border-[#233958] shadow-inner flex items-center justify-center my-auto">
                {/* Live Video Element */}
                <video
                  ref={attachVideoRef}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover scale-x-[-1]"
                />

                {/* Framing Guides: Corner L-brackets */}
                <div className="absolute inset-4 sm:inset-6 pointer-events-none">
                  <div className="absolute top-0 left-0 w-6 h-6 border-t-2 border-l-2 border-white/60 rounded-tl-sm" />
                  <div className="absolute top-0 right-0 w-6 h-6 border-t-2 border-r-2 border-white/60 rounded-tr-sm" />
                  <div className="absolute bottom-0 left-0 w-6 h-6 border-b-2 border-l-2 border-white/60 rounded-bl-sm" />
                  <div className="absolute bottom-0 right-0 w-6 h-6 border-b-2 border-r-2 border-white/60 rounded-br-sm" />
                  <div className="absolute inset-0 flex items-center justify-center">
                    <div className="w-8 h-0.5 bg-white/40" />
                    <div className="h-8 w-0.5 bg-white/40 absolute" />
                  </div>
                </div>

                {/* Top Left Live + Mirror indicator */}
                <div className="absolute top-3 left-3 flex items-center gap-2 pointer-events-none z-10">
                  <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-black/60 backdrop-blur-xs border border-white/20 text-white font-mono text-[10px] font-bold">
                    <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-ping" />
                    <span>LIVE CAM</span>
                  </span>
                  <span className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-black/60 backdrop-blur-xs border border-white/20 text-white text-[10px] font-medium">
                    <span>🪞 Cermin Aktif</span>
                  </span>
                </div>

                {/* Big Animated Countdown Overlay */}
                {countdown !== null && (
                  <div className="absolute inset-0 bg-black/45 backdrop-blur-2xs z-20 flex flex-col items-center justify-center pointer-events-none animate-in fade-in duration-150">
                    <span className="text-8xl sm:text-9xl font-black text-[#FFCF36] drop-shadow-[0_4px_16px_rgba(0,0,0,0.8)] font-mono animate-bounce">
                      {countdown}
                    </span>
                    <span className="mt-3 px-4 py-1.5 rounded-full bg-black/80 text-white font-bold text-xs uppercase tracking-wider border border-white/30">
                      Tahan pose... 📸
                    </span>
                  </div>
                )}

                {/* Camera Flash Overlay */}
                {isFlashing && (
                  <div className="absolute inset-0 bg-white z-30 pointer-events-none animate-out fade-out duration-200" />
                )}

                {/* Camera Connecting or Error Overlay */}
                {(!cameraActive || cameraError) && (
                  <div className="absolute inset-0 bg-gray-950/95 flex flex-col items-center justify-center p-6 text-center text-white z-20">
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
              </div>

              {/* Bottom Shutter Controls Deck */}
              <div className="mt-3 pt-3 border-t-2 border-[#233958]/15 flex items-center justify-between gap-3">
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
                  className="group relative flex items-center gap-2.5 sm:gap-3 px-6 sm:px-8 py-3 sm:py-3.5 rounded-full bg-gradient-to-b from-red-500 to-red-600 hover:from-red-600 hover:to-red-700 active:scale-95 text-white font-black text-sm sm:text-base uppercase tracking-wider border-2 border-[#233958] shadow-[0_4px_0_#233958,0_8px_16px_rgba(239,68,68,0.35)] transition-all disabled:opacity-50"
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
            <div className="w-52 shrink-0 bg-[#FFCF36] border-2 border-[#233958] shadow-[6px_6px_0_#233958] rounded-2xl p-3 flex flex-col justify-between hidden md:flex">
              <div>
                <div className="flex items-center justify-between pb-2 border-b-2 border-[#233958] mb-2.5">
                  <span className="font-mono text-[11px] font-black uppercase text-[#233958] tracking-wider">
                    FILMSTRIP ✦ 4 CUT
                  </span>
                  <span className="text-[10px] font-bold px-1.5 py-0.5 rounded bg-white text-[#233958] border border-[#233958]">
                    {capturedTakes.length}/{getBoothLayout(layoutId).shots}
                  </span>
                </div>

                <div className="space-y-2">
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
                        className={`aspect-[4/3] rounded-lg overflow-hidden border-2 transition-all relative flex flex-col items-center justify-center ${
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
              <div className="pt-2.5 border-t-2 border-[#233958] text-center">
                <span className="block font-black text-xs text-[#233958] tracking-widest uppercase">
                  POWERPLAY 3.0
                </span>
                <span className="block font-mono text-[9px] text-[#233958]/70">
                  CAM. PHOTO CLUB
                </span>
              </div>
            </div>

          </div>
        </main>
      )}

      {/* ======================================================== */}
      {/* 4. MODEL 2: INSTANT REVIEW & RETAKE CARD                 */}
      {/* ======================================================== */}
      {step === 'review' && model2PendingTake && (
        <main className="flex-1 flex flex-col items-center justify-center p-4 sm:p-6 animate-in fade-in duration-200">
          <div className="max-w-lg w-full bg-white rounded-2xl border-2 border-[#233958] p-6 sm:p-8 shadow-[6px_6px_0_#233958] flex flex-col items-center text-center">
            <span className="font-mono text-[11px] font-black uppercase text-red-600 tracking-wider bg-red-50 border border-red-200 px-3 py-1 rounded-full mb-2">
              Pose {currentSlotIndex + 1} dari {getBoothLayout(layoutId).shots} Selesai! 📸
            </span>
            <h3 className="text-xl sm:text-2xl font-black text-[#233958] tracking-tight mb-1">
              Apakah Anda Suka Foto Ini?
            </h3>
            <p className="text-xs text-gray-500 mb-5">
              Pilih foto ulang jika ingin mengubah gaya, atau gunakan foto untuk melanjutkan ke slot berikutnya.
            </p>

            {/* Photo Preview in frame */}
            <div className="w-full max-w-xs aspect-[4/3] rounded-xl overflow-hidden border-2 border-[#233958] shadow-[4px_4px_0_#233958] mb-6 bg-black relative">
              <img
                src={model2PendingTake}
                alt={`Preview Pose ${currentSlotIndex + 1}`}
                className="w-full h-full object-cover"
              />
              <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded bg-black/70 text-white font-mono text-[10px] font-bold">
                SLOT #{currentSlotIndex + 1}
              </span>
            </div>

            {/* Action buttons */}
            <div className="w-full grid grid-cols-2 gap-3.5">
              <button
                type="button"
                onClick={handleRetakeModel2Shot}
                className="py-3.5 px-4 rounded-xl border-2 border-red-500 bg-red-50 hover:bg-red-100 text-red-600 text-xs font-black uppercase tracking-wider transition-all shadow-[2px_2px_0_#ef4444] flex items-center justify-center gap-1.5"
              >
                <RotateCw className="w-4 h-4" />
                <span>Foto Ulang</span>
              </button>
              <button
                type="button"
                onClick={handleAcceptModel2Shot}
                className="py-3.5 px-4 rounded-xl border-2 border-[#233958] bg-[#233958] hover:bg-[#1a2b40] text-white text-xs font-black uppercase tracking-wider transition-all shadow-[2px_2px_0_#233958] flex items-center justify-center gap-1.5"
              >
                <span>Gunakan Foto</span>
                <Check className="w-4 h-4" />
              </button>
            </div>
          </div>
        </main>
      )}

      {/* ======================================================== */}
      {/* 5. STYLING & CURATION SCREEN                             */}
      {/* ======================================================== */}
      {step === 'styling' && (
        <main className="flex-1 flex flex-col lg:flex-row p-6 gap-6 items-center justify-center max-w-6xl mx-auto w-full overflow-y-auto">
          {/* Left: Frame Preview */}
          <div className="w-full lg:w-1/2 flex flex-col items-center">
            <div className="max-h-[68vh] rounded-md overflow-hidden border-2 border-gray-300 shadow-xl bg-white p-2">
              {finalStripUrl && (
                <img
                  src={finalStripUrl}
                  alt="Strip Frame"
                  className="max-h-[64vh] w-auto object-contain mx-auto"
                />
              )}
            </div>

            <span className="text-[10px] font-mono text-gray-400 mt-2">
              Waktu Desain Tersisa: {phaseSecondsLeft}s
            </span>
          </div>

          {/* Right: Customization Controls */}
          <div className="w-full lg:w-1/2 bg-white rounded-xl border border-[#223751]/10 p-6 shadow-md space-y-4">
            <div className="border-b pb-3 flex items-center justify-between">
              <div>
                <h3 className="text-base font-bold text-[#223751]">Pilih Gaya & Frame</h3>
                <p className="text-xs text-gray-500">Sesuaikan tema bingkai dan efek warna foto Anda</p>
              </div>
              <button
                onClick={finalizeAndGenerateQR}
                disabled={finalizing}
                className="px-5 py-2.5 rounded-lg bg-[#223751] hover:bg-[#1a2b40] text-white text-xs font-bold uppercase tracking-wider shadow-sm transition-all flex items-center gap-1.5 disabled:opacity-50"
              >
                <QrCode className="w-4 h-4" />
                <span>{finalizing ? 'Menyimpan…' : 'Selesai & QR'}</span>
              </button>
            </div>

            {/* Layout Options */}
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-2">Tata Letak (Layout)</label>
              <div className="grid grid-cols-2 gap-2">
                {BOOTH_LAYOUTS.slice(0, 4).map((l) => (
                  <button
                    key={l.id}
                    onClick={() => { setLayoutId(l.id); renderStrip(capturedTakes); }}
                    className={`p-2 rounded border text-left text-xs font-bold flex items-center justify-between transition-colors ${
                      layoutId === l.id ? 'bg-[#223751] text-white border-[#223751]' : 'bg-gray-50 border-gray-200'
                    }`}
                  >
                    <span>{l.name}</span>
                    {layoutId === l.id && <Check className="w-3.5 h-3.5" />}
                  </button>
                ))}
              </div>
            </div>

            {/* Frame Styles */}
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-2">Warna & Tema Bingkai</label>
              <div className="grid grid-cols-4 gap-2">
                {BOOTH_STYLES.slice(0, 8).map((s) => (
                  <button
                    key={s.id}
                    onClick={() => { setStyleId(s.id); renderStrip(capturedTakes); }}
                    className={`p-2 rounded border text-center text-[11px] font-bold truncate transition-colors ${
                      styleId === s.id ? 'border-[#223751] bg-[#DDE9F8] text-[#223751]' : 'border-gray-200 bg-gray-50'
                    }`}
                  >
                    {s.name}
                  </button>
                ))}
              </div>
            </div>

            {/* Filters */}
            <div>
              <label className="block text-xs font-bold text-gray-700 mb-2">Filter Tone</label>
              <div className="grid grid-cols-4 gap-2">
                {[
                  { id: 'normal', name: 'Original' },
                  { id: 'bw', name: 'B&W' },
                  { id: 'vintage', name: 'Vintage' },
                  { id: 'pastel', name: 'Pastel' },
                ].map((f) => (
                  <button
                    key={f.id}
                    onClick={() => { setFilterType(f.id); renderStrip(capturedTakes); }}
                    className={`py-1.5 px-2 rounded border text-xs font-bold text-center transition-colors ${
                      filterType === f.id ? 'bg-[#223751] text-white border-[#223751]' : 'bg-gray-50 border-gray-200'
                    }`}
                  >
                    {f.name}
                  </button>
                ))}
              </div>
            </div>
          </div>
        </main>
      )}

      {/* ======================================================== */}
      {/* 6. COMPLETE / DELIVERY SCREEN (ONLY PRINT + QR CODE)     */}
      {/* ======================================================== */}
      {step === 'complete' && qrResult && (
        <main className="flex-1 flex flex-col items-center justify-center p-6 animate-in fade-in duration-200">
          <div className="max-w-4xl w-full bg-white rounded-2xl border border-[#223751]/10 p-8 shadow-xl flex flex-col items-center text-center">
            
            <h2 className="text-2xl sm:text-3xl font-black text-[#223751] tracking-tight uppercase">
              Foto Anda Siap Diambil! 📸
            </h2>
            <p className="text-xs sm:text-sm text-gray-600 mt-1 max-w-lg leading-relaxed">
              Pindai kode QR dengan kamera smartphone Anda untuk mengakses dan menyimpan foto digital secara langsung.
            </p>

            {/* Delivery Card: QR on Left, Strip on Right */}
            <div className="mt-6 w-full grid grid-cols-1 md:grid-cols-2 gap-8 items-center bg-[#F3F7FC] p-6 rounded-xl border border-[#223751]/10">
              
              {/* QR Code Presentation (Local SVG/DataURL) */}
              <div className="flex flex-col items-center">
                <div className="p-4 bg-white rounded-xl border-2 border-[#223751] shadow-lg flex items-center justify-center">
                  <LocalQRCode
                    value={
                      typeof window !== 'undefined'
                        ? `${window.location.origin}${qrResult.claimUrl}`
                        : qrResult.claimUrl
                    }
                    size={240}
                  />
                </div>
                <span className="mt-3 px-3 py-1 rounded-full bg-[#223751] text-white text-[10px] font-mono font-bold uppercase tracking-wider">
                  Scan dengan Kamera HP
                </span>
              </div>

              {/* Final Strip Preview */}
              <div className="flex flex-col items-center">
                {finalStripUrl && (
                  <div className="max-h-56 rounded border border-gray-300 shadow-md overflow-hidden bg-white p-1.5">
                    <img
                      src={finalStripUrl}
                      alt="Final Strip"
                      className="max-h-52 w-auto object-contain mx-auto"
                    />
                  </div>
                )}
                <span className="font-mono text-[11px] text-gray-500 font-bold mt-2">
                  Session ID: {qrResult.sessionId}
                </span>
              </div>
            </div>

            {/* Print Toast Notification */}
            {printToast && (
              <div className="mt-4 p-3 rounded-lg bg-indigo-50 border border-indigo-200 text-indigo-900 text-xs font-bold flex items-center gap-2">
                <Printer className="w-4 h-4 text-indigo-600" />
                <span>{printToast}</span>
              </div>
            )}

            {/* Bottom Delivery Actions (ONLY PRINT + NEXT VISITOR) */}
            <div className="mt-6 w-full flex flex-col sm:flex-row items-center justify-between gap-4 pt-4 border-t border-gray-200">
              <div className="flex items-center gap-2 text-xs font-mono font-bold text-gray-600">
                <Clock className="w-4 h-4 text-red-500 animate-pulse" />
                <span>Reset otomatis dalam:</span>
                <span className="text-red-600 font-black text-sm">{autoResetSeconds}s</span>
              </div>

              <div className="flex items-center gap-3 w-full sm:w-auto">
                {/* PHYSICAL PRINT BUTTON ONLY */}
                <button
                  type="button"
                  onClick={handlePrintSilent}
                  disabled={isPrinting}
                  className="w-full sm:w-auto px-6 py-3 rounded-lg bg-[#5076AE] hover:bg-[#3f6091] text-white text-xs font-black uppercase tracking-wider shadow-md transition-all flex items-center justify-center gap-2"
                >
                  <Printer className="w-4 h-4" />
                  <span>{isPrinting ? 'Mencetak…' : `Cetak Fisik (${boothSettings.printerCopies || 1} Lembar)`}</span>
                </button>

                {/* NEXT VISITOR CTA */}
                <button
                  type="button"
                  onClick={resetToIdle}
                  className="w-full sm:w-auto px-6 py-3 rounded-lg bg-[#223751] hover:bg-[#1a2b40] text-white text-xs font-black uppercase tracking-wider shadow-md transition-all flex items-center justify-center gap-2"
                >
                  <span>Pengunjung Berikutnya / Selesai</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>

          </div>
        </main>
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
