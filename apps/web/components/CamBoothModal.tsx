'use client';

import { useLanguage } from './LanguageProvider';
import Link from 'next/link';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import {
  X, Camera, Sparkles, Download, CheckCircle2, RefreshCw,
  Clock, ArrowRight, ArrowLeft, ArrowUp, ArrowDown, ShieldCheck, AlertCircle, Check, Palette,
  Smile, Sliders, Type, Trash2, RotateCw, RotateCcw, Move, ZoomIn, ZoomOut, Shuffle, Layers,
  Video, Film, Play, QrCode, Copy, Printer
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { uploadSelfie, updateConsent, User, startBoothSession, finalizeBoothSession, BoothFinalizeResponse } from '../lib/api';
import { BOOTH_STYLES, BOOTH_LAYOUTS, BoothStyleId, BoothLayout, getBoothLayout, getBoothStyle, DEFAULT_POSE_GUIDANCE } from '../lib/photobooth/designs';
import { renderPhotoStrip, PhotoCropAdjustment } from '../lib/photobooth/render';
import { printImageViaBrowser } from '../lib/photobooth/printA5';
import { recordLivePhotoTake, cleanupLivePhotoTakes, LivePhotoTake } from '../lib/photobooth/livePhotoRecorder';
import { renderAnimatedStripGif, renderAnimatedStripWebm, createAnimatedStripPlayer } from '../lib/photobooth/animatedFrameRenderer';
import BoothStylePreview from './BoothStylePreview';
import { useDialogFocus } from './useDialogFocus';
import BoothCancelDialog from './BoothCancelDialog';
import LocalQRCode from './LocalQRCode';

interface CamBoothModalProps {
  isOpen: boolean;
  onClose: () => void;
  user?: User | null;
  onSuccess?: () => void;
  initialStyle?: BoothStyleId;
  initialLayout?: BoothLayout;
  initialCaption?: string;
  overlayUrl?: string | null;
  logoUrl?: string | null;
  eventPoseGuidance?: string[] | null;
  mode?: 'MODEL_1' | 'MODEL_2';
}

type FrameType = BoothLayout;
type FilterType = 'normal' | 'k-glow' | 'noir' | 'vintage' | 'retro-cool';

interface PlacedSticker {
  id: string;
  content: string;
  label: string;
  type: 'emoji' | 'badge';
  color?: string;
  x: number; // percentage 0-100
  y: number; // percentage 0-100
  scale: number;
  rotation: number;
}

const FILTERS: { id: FilterType; label: string; css: string; desc: string }[] = [
  { id: 'normal', label: 'Original', css: 'none', desc: 'Natural clear studio look' },
  { id: 'k-glow', label: 'K-Glow', css: 'brightness(1.08) contrast(0.98) saturate(1.15)', desc: 'Soft bright skin tone' },
  { id: 'noir', label: 'Seoul Noir', css: 'grayscale(1) contrast(1.25) brightness(0.95)', desc: 'Classic monochrome' },
  { id: 'vintage', label: 'Warm Film', css: 'sepia(0.3) contrast(1.1) saturate(1.2) hue-rotate(-10deg)', desc: '90s analog photo vibe' },
  { id: 'retro-cool', label: 'Cyan Chill', css: 'saturate(0.9) hue-rotate(15deg) contrast(1.05)', desc: 'Cool modern aesthetic' },
];

const FRAME_COLORS: { id: string; name: string; bg: string; text: string; border: string }[] = [
  { id: 'paper', name: 'Studio Paper', bg: '#F3F0E9', text: '#171714', border: '#D8D4CB' },
  { id: 'ink', name: 'Darkroom Ink', bg: '#171714', text: '#F3F0E9', border: '#2C2B26' },
  { id: 'white', name: 'Pure White', bg: '#FFFFFF', text: '#171714', border: '#E2E8F0' },
  { id: 'vermilion', name: 'Vermilion', bg: '#E64B32', text: '#FFFFFF', border: '#D43D25' },
  { id: 'sky', name: 'Seoul Sky', bg: '#DDEAF8', text: '#1E3A5F', border: '#BACFE6' },
  { id: 'lavender', name: 'Pastel Lavender', bg: '#EBE5F7', text: '#362354', border: '#D4C9ED' },
  { id: 'mint', name: 'Matcha Mint', bg: '#E0F2E6', text: '#1E462B', border: '#BEDEC8' },
  { id: 'sakura', name: 'Sakura Pink', bg: '#FDE6ED', text: '#5E2034', border: '#F4C0D0' },
  { id: 'butter', name: 'Butter Cream', bg: '#FAF3D7', text: '#544117', border: '#E8DDB1' },
];

const STICKER_PACKS = [
  {
    category: 'Cute Accents',
    stickers: [
      { id: 'heart', content: '💖', label: 'Sparkle Heart', type: 'emoji' as const },
      { id: 'cat', content: '🐱', label: 'Cat Ears', type: 'emoji' as const },
      { id: 'crown', content: '👑', label: 'Crown', type: 'emoji' as const },
      { id: 'sparkles', content: '✨', label: 'Sparkles', type: 'emoji' as const },
      { id: 'ribbon', content: '🎀', label: 'Ribbon', type: 'emoji' as const },
      { id: 'shades', content: '🕶️', label: 'Cool Shades', type: 'emoji' as const },
      { id: 'blossom', content: '🌸', label: 'Blossom', type: 'emoji' as const },
      { id: 'cherries', content: '🍒', label: 'Cherries', type: 'emoji' as const },
    ],
  },
  {
    category: 'Vibes & Doodles',
    stickers: [
      { id: 'peace', content: '✌️', label: 'Peace Sign', type: 'emoji' as const },
      { id: 'camera', content: '📸', label: 'Camera', type: 'emoji' as const },
      { id: 'party', content: '🥳', label: 'Party', type: 'emoji' as const },
      { id: 'fire', content: '🔥', label: 'Fire', type: 'emoji' as const },
      { id: 'bear', content: '🧸', label: 'Teddy', type: 'emoji' as const },
      { id: 'cloud', content: '☁️', label: 'Soft Cloud', type: 'emoji' as const },
      { id: 'star', content: '⭐', label: 'Star', type: 'emoji' as const },
      { id: 'kiss', content: '💋', label: 'Kiss', type: 'emoji' as const },
    ],
  },
  {
    category: 'Photo Stamps',
    stickers: [
      { id: 'bestie', content: 'BESTIE', label: 'Bestie Badge', type: 'badge' as const, color: '#E64B32' },
      { id: 'moment', content: 'MOMENT', label: 'Moment Badge', type: 'badge' as const, color: '#171714' },
      { id: 'lovely', content: 'LOVELY', label: 'Lovely Badge', type: 'badge' as const, color: '#E06287' },
      { id: 'chill', content: 'CHILL VIBES', label: 'Chill Badge', type: 'badge' as const, color: '#41729F' },
      { id: 'camclub', content: 'CAM. CLUB', label: 'Club Badge', type: 'badge' as const, color: '#274472' },
      { id: 'perfect', content: '100% PERFECT', label: '100% Badge', type: 'badge' as const, color: '#166534' },
    ],
  },
];

const SESSION_TIMEOUT_SECONDS = 10 * 60; // 10 minutes total take timeout

export default function CamBoothModal({
  isOpen,
  onClose,
  user,
  onSuccess,
  initialStyle = 'signature',
  initialLayout = '4-cut',
  initialCaption = 'Capture at moment',
  overlayUrl = null,
  logoUrl = null,
  eventPoseGuidance = null,
  mode = 'MODEL_1',
}: CamBoothModalProps) {
  const { t, language } = useLanguage();
  const dialogRef = useRef<HTMLDivElement>(null);

  const poseGuides = eventPoseGuidance && eventPoseGuidance.length > 0 ? eventPoseGuidance : DEFAULT_POSE_GUIDANCE;
  const [showPoseGuidance, setShowPoseGuidance] = useState(true);
  const [shotOrder, setShotOrder] = useState<number[]>([]);
  const [cropAdjustments, setCropAdjustments] = useState<PhotoCropAdjustment[]>([]);
  const [selectedSlotIndex, setSelectedSlotIndex] = useState(0);

  const [cameraReady, setCameraReady] = useState(false);
  const [faceConsent, setFaceConsent] = useState(false);
  const [step, setStep] = useState<'configure' | 'capturing' | 'confirm-shot' | 'preview' | 'complete'>('configure');

  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const [isKioskEnv, setIsKioskEnv] = useState(false);
  const [isPrinting, setIsPrinting] = useState(false);
  const [printSuccessMsg, setPrintSuccessMsg] = useState<string | null>(null);

  const handleRequestClose = useCallback(() => {
    if (step === 'complete') {
      onClose();
    } else {
      setShowCancelDialog(true);
    }
  }, [step, onClose]);

  const handleConfirmCancel = useCallback(() => {
    setShowCancelDialog(false);
    stopCamera();
    resetBooth();
    onClose();
  }, [onClose]);

  useDialogFocus(isOpen, dialogRef, handleRequestClose);

  // Kiosk guard: Intercept browser reload or accidental tab close during session
  useEffect(() => {
    if (!isOpen || step === 'complete') return;
    const handleBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = '';
    };
    window.addEventListener('beforeunload', handleBeforeUnload);
    return () => window.removeEventListener('beforeunload', handleBeforeUnload);
  }, [isOpen, step]);
  const [frameType, setFrameType] = useState<FrameType>(initialLayout);
  const [filter, setFilter] = useState<FilterType>('k-glow');
  const [frameColor, setFrameColor] = useState(getBoothStyle(initialStyle).palette);
  const [designStyle, setDesignStyle] = useState<BoothStyleId>(initialStyle);
  const [baseStripUrl, setBaseStripUrl] = useState<string | null>(null);
  const [renderingStrip, setRenderingStrip] = useState(false);
  const [previewWidth, setPreviewWidth] = useState(240);
  const renderVersion = useRef(0);
  const captureTimer = useRef<ReturnType<typeof setInterval> | null>(null);
  const retryTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const sessionActive = useRef(false);
  const timeoutAction = useRef<() => void>(() => {});
  const [faceLinked, setFaceLinked] = useState(user?.hasScannedFace || false);
  const [isLinkingFace, setIsLinkingFace] = useState(false);
  const [faceLinkError, setFaceLinkError] = useState<string | null>(null);

  // Total session countdown timer (10 minutes)
  const [sessionSecondsLeft, setSessionSecondsLeft] = useState<number>(SESSION_TIMEOUT_SECONDS);

  // Capture sequence
  const [countdown, setCountdown] = useState<number | null>(null);
  const [currentShotIndex, setCurrentShotIndex] = useState(0);
  const [pendingShot, setPendingShot] = useState<string | null>(null);
  const [pendingRawShot, setPendingRawShot] = useState<string | null>(null);
  const [capturedShots, setCapturedShots] = useState<string[]>([]);
  const [rawCapturedShots, setRawCapturedShots] = useState<string[]>([]);
  const [flash, setFlash] = useState(false);
  const [isProcessingAI, setIsProcessingAI] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  // Customization & Stickers state
  const [stickers, setStickers] = useState<PlacedSticker[]>([]);
  const [activeCustomTab, setActiveCustomTab] = useState<'frame' | 'adjust' | 'stickers' | 'filter' | 'text'>('frame');
  const [stripTitle, setStripTitle] = useState(initialCaption);
  const [showDateStamp, setShowDateStamp] = useState(true);
  const [activeStickerCategory, setActiveStickerCategory] = useState('Cute Accents');
  const [draggingStickerId, setDraggingStickerId] = useState<string | null>(null);

  // Model 1 Burst & Auto-shutter state
  const [autoBurstEnabled, setAutoBurstEnabled] = useState(false);
  const autoBurstTimer = useRef<ReturnType<typeof setInterval> | null>(null);

  // Live Photo & Animated Frame States
  const [liveTakes, setLiveTakes] = useState<LivePhotoTake[]>([]);
  const [pendingLiveTake, setPendingLiveTake] = useState<LivePhotoTake | null>(null);
  const [isLivePreview, setIsLivePreview] = useState(false);
  const [previewingLiveIndex, setPreviewingLiveIndex] = useState<number | null>(null);
  const [exportingLive, setExportingLive] = useState<'gif' | 'webm' | null>(null);
  const liveCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const livePlayerRef = useRef<{ stop: () => void } | null>(null);

  // Storage & QR Code Claim States
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [finalizingSession, setFinalizingSession] = useState(false);
  const [qrClaimResult, setQrClaimResult] = useState<BoothFinalizeResponse | null>(null);
  const [autoResetSeconds, setAutoResetSeconds] = useState(60);
  const [copiedLink, setCopiedLink] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const stripPreviewRef = useRef<HTMLDivElement | null>(null);
  const [finalStripUrl, setFinalStripUrl] = useState<string | null>(null);

  const totalShotsRequired = getBoothLayout(frameType).shots;

  // Callback ref: Ensures ANY video element mounted gets the live camera stream immediately!
  const setVideoRef = useCallback((node: HTMLVideoElement | null) => {
    videoRef.current = node;
    if (node && streamRef.current) {
      if (node.srcObject !== streamRef.current) {
        node.srcObject = streamRef.current;
      }
      node.play().catch((err) => console.warn('Video auto-play notice:', err));
    }
  }, []);

  // Initialize camera and session timeout
  useEffect(() => {
    sessionActive.current = isOpen;
    if (isOpen) {
      setStripTitle(initialCaption);
      setDesignStyle(initialStyle);
      setFrameColor(getBoothStyle(initialStyle).palette);
      setFrameType(initialLayout);
      startCamera();
      // Phase 1 timer: 60s for Model 1 (Burst), 180s for Model 2 (Fixed-Slot)
      setSessionSecondsLeft(mode === 'MODEL_1' ? 60 : 180);
    } else {
      stopCamera();
      resetBooth();
    }
    return () => {
      sessionActive.current = false;
      if (captureTimer.current) clearInterval(captureTimer.current);
      if (retryTimer.current) clearTimeout(retryTimer.current);
      if (autoBurstTimer.current) clearInterval(autoBurstTimer.current);
      renderVersion.current += 1;
      stopCamera();
    };
  }, [isOpen, mode]);

  // Synchronize video element whenever step changes
  useEffect(() => {
    if (videoRef.current && streamRef.current) {
      if (videoRef.current.srcObject !== streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
      }
      videoRef.current.play().catch((err) => console.warn('Video play on step change notice:', err));
    }
  }, [step]);

  // Session timer countdown (Phase 1 & Phase 2 timers)
  useEffect(() => {
    if (!isOpen || step === 'complete') return;
    const timer = setTimeout(() => {
      if (sessionSecondsLeft <= 0) timeoutAction.current();
      else setSessionSecondsLeft(sessionSecondsLeft - 1);
    }, sessionSecondsLeft <= 0 ? 0 : 1000);
    return () => clearTimeout(timer);
  }, [isOpen, sessionSecondsLeft, step]);

  const handleTimeoutExpiry = useCallback(() => {
    if (captureTimer.current) clearInterval(captureTimer.current);
    if (retryTimer.current) clearTimeout(retryTimer.current);
    if (autoBurstTimer.current) clearInterval(autoBurstTimer.current);
    stopCamera();

    if (step === 'capturing' && mode === 'MODEL_1') {
      const shotsToUse = rawCapturedShots.length > 0 ? rawCapturedShots : capturedShots;
      if (shotsToUse.length > 0) {
        setErrorMessage(t("Waktu Habis! Mengalihkan ke pemilihan foto & frame…"));
        setStep('preview');
        setSessionSecondsLeft(120); // Phase 2 timer for Model 1: 120s
        const defaultSlots = Array.from({ length: totalShotsRequired }, (_, i) => i % shotsToUse.length);
        setShotOrder(defaultSlots);
        renderStripCanvas(defaultSlots.map((i) => shotsToUse[i]));
      } else {
        setErrorMessage(t("Session timeout. Time has expired."));
        setStep('configure');
      }
    } else if (capturedShots.length > 0) {
      setErrorMessage(t("Session timeout. Time has expired. Generating your strip with existing photos…"));
      setStep('preview');
      setSessionSecondsLeft(90); // Phase 2 timer for Model 2: 90s
      renderStripCanvas(rawCapturedShots.length > 0 ? rawCapturedShots : capturedShots);
    } else {
      setErrorMessage(t("Session timeout. Time has expired."));
      setStep('configure');
    }
  }, [step, mode, capturedShots, rawCapturedShots, totalShotsRequired, t]);

  useEffect(() => { timeoutAction.current = handleTimeoutExpiry; });
  useEffect(() => {
    const container = stripPreviewRef.current;
    if (!container) return;
    const observer = new ResizeObserver(([entry]) => setPreviewWidth(entry.contentRect.width));
    observer.observe(container);
    return () => observer.disconnect();
  }, [step, baseStripUrl]);

  const startCamera = async () => {
    try {
      if (streamRef.current && streamRef.current.active) {
        if (videoRef.current && videoRef.current.srcObject !== streamRef.current) {
          videoRef.current.srcObject = streamRef.current;
          videoRef.current.play().catch(() => {});
        }
        return;
      }

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 1280, min: 640 },
          height: { ideal: 960, min: 480 },
          facingMode: 'user',
        },
        audio: false,
      });

      if (!sessionActive.current) { stream.getTracks().forEach((track) => track.stop()); return; }
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});
      }
    } catch (err: any) {
      console.warn('Camera error:', err);
      setErrorMessage(
        err.name === 'NotAllowedError'
          ? 'Camera access was denied. Please allow camera permissions in your browser.'
          : 'Could not access camera. Please check your camera settings.'
      );
    }
  };

  const stopCamera = () => {
    setCameraReady(false);
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
  };

  const resetBooth = () => {
    if (autoBurstTimer.current) {
      clearInterval(autoBurstTimer.current);
      autoBurstTimer.current = null;
    }
    if (livePlayerRef.current) {
      livePlayerRef.current.stop();
      livePlayerRef.current = null;
    }
    setAutoBurstEnabled(false);
    setIsLivePreview(false);
    setPreviewingLiveIndex(null);
    setExportingLive(null);
    setSessionId(null);
    setFinalizingSession(false);
    setQrClaimResult(null);
    setAutoResetSeconds(60);
    setCopiedLink(false);
    cleanupLivePhotoTakes(liveTakes);
    setLiveTakes([]);
    setPendingLiveTake(null);
    setStep('configure');
    setFaceConsent(false);
    setCountdown(null);
    setCurrentShotIndex(0);
    setPendingShot(null);
    setPendingRawShot(null);
    setCapturedShots([]);
    setRawCapturedShots([]);
    setStickers([]);
    setFinalStripUrl(null);
    setBaseStripUrl(null);
    setFaceLinked(false);
    setErrorMessage(null);
    setIsProcessingAI(false);
    setSessionSecondsLeft(mode === 'MODEL_1' ? 60 : 180);
  };

  // Model 1: Start Burst Capture Phase (60 seconds)
  const startModel1BurstCapture = () => {
    if (!faceConsent || sessionSecondsLeft <= 0 || !streamRef.current?.active) {
      if (!streamRef.current?.active) setErrorMessage(t('Please enable your camera before taking photos.'));
      return;
    }
    cleanupLivePhotoTakes(liveTakes);
    setLiveTakes([]);
    setCapturedShots([]);
    setRawCapturedShots([]);
    setStickers([]);
    setCurrentShotIndex(0);
    setPendingShot(null);
    setPendingRawShot(null);
    setStep('capturing');
    setSessionSecondsLeft(60);
    startBoothSession({ mode }).then((res) => {
      if (res?.sessionId) setSessionId(res.sessionId);
    }).catch((err) => console.warn('Start session notice:', err));
  };

  // Model 1: Snap Photo immediately during burst phase + record 1.5s live clip
  const snapPhotoModel1 = () => {
    const video = videoRef.current;
    if (!video || !sessionActive.current) return;

    if (!video.srcObject && streamRef.current) {
      video.srcObject = streamRef.current;
      video.play().catch(() => {});
    }

    if (video.videoWidth === 0 || video.readyState < 2) {
      retryTimer.current = setTimeout(() => snapPhotoModel1(), 150);
      return;
    }

    setFlash(true);
    setTimeout(() => setFlash(false), 250);

    const activeFilterCss = FILTERS.find((f) => f.id === filter)?.css;

    // Record Live Photo take asynchronously
    recordLivePhotoTake(video, streamRef.current, {
      durationMs: 1500,
      sampleCount: 10,
      filterCss: activeFilterCss,
    }).then((take) => {
      setLiveTakes((prev) => [...prev, take]);
      setRawCapturedShots((prev) => [...prev, take.rawStillDataUrl]);
      setCapturedShots((prev) => [...prev, take.stillDataUrl]);
    }).catch((err) => {
      console.warn('Live photo recording notice:', err);
    });
  };

  // Model 1: Toggle Auto-Shutter every 4 seconds
  const toggleAutoBurst = () => {
    if (autoBurstEnabled) {
      if (autoBurstTimer.current) clearInterval(autoBurstTimer.current);
      autoBurstTimer.current = null;
      setAutoBurstEnabled(false);
    } else {
      setAutoBurstEnabled(true);
      snapPhotoModel1();
      autoBurstTimer.current = setInterval(() => {
        if (!sessionActive.current) return;
        snapPhotoModel1();
      }, 4000);
    }
  };

  // Keyboard shortcut for Model 1 manual shutter (Space key)
  useEffect(() => {
    if (!isOpen || step !== 'capturing' || mode !== 'MODEL_1') return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.code === 'Space' && !e.repeat) {
        e.preventDefault();
        snapPhotoModel1();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [isOpen, step, mode]);

  // Hardware Bridge & Kiosk trigger integration (Arcade button / footswitch)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const bridge = (window as any).kioskBridge;
    if (bridge) {
      setIsKioskEnv(true);
      const unsub = bridge.onHardwareTrigger?.((data: any) => {
        if (!isOpen) return;
        if (step === 'capturing' && mode === 'MODEL_1') {
          snapPhotoModel1();
        }
      });
      return () => unsub?.();
    }
  }, [isOpen, step, mode]);

  // Silent print dispatcher for native kiosk & hardware bridge
  const handleSilentPrint = async () => {
    if (!finalStripUrl || isPrinting) return;
    setIsPrinting(true);
    setPrintSuccessMsg(null);
    try {
      const bridgeLayout =
        frameType === '4-cut' ? 'strip_2x6' : frameType === 'a5-collage' ? 'paper_a5' : 'card_4r';
      const bridge = typeof window !== 'undefined' ? (window as any).kioskBridge : null;
      if (bridge?.printSilent) {
        const res = await bridge.printSilent({
          image_path: finalStripUrl,
          copies: 1,
          layout: bridgeLayout
        });
        if (res.success) {
          setPrintSuccessMsg(t('Foto berhasil dikirim ke printer!'));
        } else {
          setPrintSuccessMsg(t('Gagal mengirim ke printer: ') + (res.error || ''));
        }
      } else {
        const resp = await fetch('http://127.0.0.1:8765/api/print/silent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            image_path: finalStripUrl,
            copies: 1,
            layout: bridgeLayout,
            dry_run: false
          })
        });
        const printData = await resp.json().catch(() => ({}));
        if (resp.ok && printData.success !== false && !printData.dry_run) {
          setPrintSuccessMsg(t('Foto berhasil dikirim ke antrean cetak!'));
        } else {
          setPrintSuccessMsg(printData.error || t('Printer bridge offline atau tidak merespons.'));
        }
      }
    } catch {
      setPrintSuccessMsg(t('Printer offline atau antrean cetak belum siap.'));
    } finally {
      setIsPrinting(false);
      setTimeout(() => setPrintSuccessMsg(null), 6000);
    }
  };

  // Model 1: Finish burst capture phase and transition to preview / edit
  const finishModel1Capture = () => {
    if (autoBurstTimer.current) {
      clearInterval(autoBurstTimer.current);
      autoBurstTimer.current = null;
    }
    setAutoBurstEnabled(false);
    stopCamera();

    const shotsToUse = rawCapturedShots.length > 0 ? rawCapturedShots : capturedShots;
    if (shotsToUse.length === 0) {
      setErrorMessage(t('Ambil setidaknya 1 foto sebelum melanjutkan ke pemilihan frame.'));
      return;
    }

    setStep('preview');
    setSessionSecondsLeft(120); // Phase 2: 120s timer for Model 1
    const reqShots = getBoothLayout(frameType).shots;
    const defaultSlots = Array.from({ length: reqShots }, (_, i) => i % shotsToUse.length);
    setShotOrder(defaultSlots);
    setCropAdjustments(Array.from({ length: reqShots }, () => ({ zoom: 1, offsetX: 0, offsetY: 0 })));
    const slotShots = defaultSlots.map((i) => shotsToUse[i]);
    renderStripCanvas(slotShots);

    try {
      confetti({
        particleCount: 110,
        spread: 75,
        origin: { y: 0.6 },
        colors: ['#5076AE', '#DDE9F8', '#223751', '#F8E4EC'],
      });
    } catch {}
  };

  // Start sequence for first shot (Model 2)
  const startCaptureSequence = () => {
    if (!faceConsent || sessionSecondsLeft <= 0 || !streamRef.current?.active) {
      if (!streamRef.current?.active) setErrorMessage(t('Please enable your camera before taking photos.'));
      return;
    }
    cleanupLivePhotoTakes(liveTakes);
    setLiveTakes([]);
    setCapturedShots([]);
    setRawCapturedShots([]);
    setStickers([]);
    setCurrentShotIndex(0);
    setPendingShot(null);
    setPendingRawShot(null);
    setPendingLiveTake(null);
    setStep('capturing');
    startBoothSession({ mode }).then((res) => {
      if (res?.sessionId) setSessionId(res.sessionId);
    }).catch((err) => console.warn('Start session notice:', err));
    triggerCountdown(0);
  };

  // 3-second countdown before taking the photo
  const triggerCountdown = (shotIdx: number) => {
    setStep('capturing');
    let count = 3;
    setCountdown(count);

    if (captureTimer.current) clearInterval(captureTimer.current);
    const interval = setInterval(() => {
      if (!sessionActive.current) { clearInterval(interval); return; }
      count -= 1;
      if (count > 0) {
        setCountdown(count);
      } else {
        clearInterval(interval);
        setCountdown(null);
        snapPhoto(shotIdx);
      }
    }, 1000);
    captureTimer.current = interval;
  };

  // Capture photo from live video stream + 1.5s live clip for Model 2
  const snapPhoto = async (shotIdx: number) => {
    const video = videoRef.current;
    if (!video || !sessionActive.current) return;

    if (!video.srcObject && streamRef.current) {
      video.srcObject = streamRef.current;
      video.play().catch(() => {});
    }

    if (video.videoWidth === 0 || video.readyState < 2) {
      retryTimer.current = setTimeout(() => snapPhoto(shotIdx), 150);
      return;
    }

    setFlash(true);
    setTimeout(() => setFlash(false), 250);

    const activeFilterCss = FILTERS.find((f) => f.id === filter)?.css;

    try {
      const take = await recordLivePhotoTake(video, streamRef.current, {
        durationMs: 1500,
        sampleCount: 10,
        filterCss: activeFilterCss,
      });

      setPendingRawShot(take.rawStillDataUrl);
      setPendingShot(take.stillDataUrl);
      setPendingLiveTake(take);
      setStep('confirm-shot');
    } catch (err) {
      console.warn('Live photo snap error:', err);
      const canvasRaw = document.createElement('canvas');
      canvasRaw.width = video.videoWidth || 1280;
      canvasRaw.height = video.videoHeight || 960;
      const ctxRaw = canvasRaw.getContext('2d');
      if (ctxRaw) {
        ctxRaw.translate(canvasRaw.width, 0);
        ctxRaw.scale(-1, 1);
        ctxRaw.drawImage(video, 0, 0, canvasRaw.width, canvasRaw.height);
      }
      const rawDataUrl = canvasRaw.toDataURL('image/jpeg', 0.95);
      setPendingRawShot(rawDataUrl);
      setPendingShot(rawDataUrl);
      setStep('confirm-shot');
    }
  };

  // User confirms the shot -> advance to next shot or finish
  const handleConfirmCurrentShot = () => {
    if (!pendingShot || !pendingRawShot) return;

    const updatedShots = [...capturedShots];
    const updatedRawShots = [...rawCapturedShots];
    const updatedLiveTakes = [...liveTakes];

    updatedShots[currentShotIndex] = pendingShot;
    updatedRawShots[currentShotIndex] = pendingRawShot;
    if (pendingLiveTake) {
      updatedLiveTakes[currentShotIndex] = pendingLiveTake;
    }

    setCapturedShots(updatedShots);
    setRawCapturedShots(updatedRawShots);
    setLiveTakes(updatedLiveTakes);
    setPendingShot(null);
    setPendingRawShot(null);
    setPendingLiveTake(null);

    const nextIndex = currentShotIndex + 1;
    if (nextIndex < totalShotsRequired) {
      setCurrentShotIndex(nextIndex);
      triggerCountdown(nextIndex);
    } else {
      finishAndOpenCustomizer(updatedShots, updatedRawShots);
    }
  };

  // User requests to retake the current shot
  const handleRetakeCurrentShot = () => {
    setPendingShot(null);
    setPendingRawShot(null);
    setPendingLiveTake(null);
    triggerCountdown(currentShotIndex);
  };

  // Initial completion & local preview rendering (CAM-P2-07: Local-only, no automatic selfie upload)
  const finishAndOpenCustomizer = async (shots: string[], rawShots: string[]) => {
    stopCamera();
    setStep('preview');
    setSessionSecondsLeft(mode === 'MODEL_1' ? 120 : 90);
    setIsProcessingAI(false);
    setErrorMessage(null);

    const shotsToUse = rawShots.length > 0 ? rawShots : shots;
    const reqShots = getBoothLayout(frameType).shots;
    const defaultSlots = Array.from({ length: reqShots }, (_, i) => i % (shotsToUse.length || 1));
    setShotOrder(defaultSlots);
    setCropAdjustments(Array.from({ length: reqShots }, () => ({ zoom: 1, offsetX: 0, offsetY: 0 })));

    // Render initial canvas locally
    try {
      const slotShots = defaultSlots.map((i) => shotsToUse[i] || shotsToUse[0]);
      await renderStripCanvas(slotShots, frameColor, filter, stickers, stripTitle, showDateStamp);
    } catch {
      setErrorMessage(t("Could not create your photo strip."));
    }

    try {
      confetti({
        particleCount: 110,
        spread: 75,
        origin: { y: 0.6 },
        colors: ['#5076AE', '#DDE9F8', '#223751', '#F8E4EC'],
      });
    } catch (e) {}
  };

  // Explicit opt-in for face enrollment (distinct optional action)
  const handleOptInFaceEnrollment = async () => {
    if (!user) return;
    const shotsToUse = rawCapturedShots.length > 0 ? rawCapturedShots : capturedShots;
    if (shotsToUse.length === 0) return;

    setIsLinkingFace(true);
    setFaceLinkError(null);
    try {
      // 1. Explicitly record FACE_ENROLLMENT consent
      await updateConsent('FACE_ENROLLMENT', true);

      // 2. Upload first shot to bind 512-d ArcFace vector
      const primaryShotBlob = await (await fetch(shotsToUse[0])).blob();
      await uploadSelfie(user.id, primaryShotBlob);

      setFaceLinked(true);
      onSuccess?.();
    } catch (err: any) {
      console.warn('Face enrollment error:', err);
      setFaceLinkError(err.message || t('Could not link face. You can still download your photo strip.'));
    } finally {
      setIsLinkingFace(false);
    }
  };

  // Initialize shot order and crop adjustments when entering preview
  useEffect(() => {
    if (step === 'preview') {
      const shotsToUse = rawCapturedShots.length > 0 ? rawCapturedShots : capturedShots;
      if (shotsToUse.length > 0) {
        const reqShots = getBoothLayout(frameType).shots;
        if (shotOrder.length !== reqShots) {
          setShotOrder(Array.from({ length: reqShots }, (_, i) => i % shotsToUse.length));
        }
        if (cropAdjustments.length !== reqShots) {
          setCropAdjustments(Array.from({ length: reqShots }, () => ({ zoom: 1, offsetX: 0, offsetY: 0 })));
        }
      }
    }
  }, [step, rawCapturedShots, capturedShots, frameType]);

  // Helper function to render the complete photobooth strip onto canvas with filters & stickers
  const renderStripCanvas = async (
    shots: string[],
    currentColor = frameColor,
    currentFilter = filter,
    currentStickers = stickers,
    currentTitle = stripTitle,
    currentShowDate = showDateStamp,
    currentCrop = cropAdjustments,
    currentOrder = shotOrder,
    currentLayout = frameType,
    currentStyle = designStyle
  ) => {
    const version = ++renderVersion.current;
    setRenderingStrip(true);
    try {
      const result = await renderPhotoStrip({
        shots,
        layout: currentLayout,
        style: currentStyle,
        palette: currentColor,
        filter: FILTERS.find((item) => item.id === currentFilter)?.css,
        title: currentTitle,
        name: currentShowDate && user ? user.name : undefined,
        date: currentShowDate
          ? new Date().toLocaleDateString(language === 'id' ? 'id-ID' : 'en-GB', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            })
          : undefined,
        stickers: currentStickers,
        cropAdjustments: currentCrop,
        overlayUrl: overlayUrl || undefined,
        logoUrl: logoUrl || undefined,
      });
      if (version === renderVersion.current && sessionActive.current) {
        setBaseStripUrl(result.baseDataUrl);
        setFinalStripUrl(result.dataUrl);
      }
      return result.dataUrl;
    } catch {
      if (version === renderVersion.current) setErrorMessage(t('Could not create your photo strip.'));
      return null;
    } finally {
      if (version === renderVersion.current) setRenderingStrip(false);
    }
  };

  useEffect(() => {
    if (!isOpen || (step !== 'preview' && step !== 'complete')) return;
    const timeout = setTimeout(() => {
      reRenderWith();
    }, 80);
    return () => clearTimeout(timeout);
  }, [designStyle, frameType, frameColor, filter, stripTitle, showDateStamp, stickers, step, isOpen, cropAdjustments, shotOrder]);

  // Re-render strip when customization options change
  const reRenderWith = (
    newColor = frameColor,
    newFilter = filter,
    newStickers = stickers,
    newTitle = stripTitle,
    newShowDate = showDateStamp,
    newCrop = cropAdjustments,
    newOrder = shotOrder,
    newLayout = frameType,
    newStyle = designStyle
  ) => {
    const shotsToUse = rawCapturedShots.length > 0 ? rawCapturedShots : capturedShots;
    if (shotsToUse.length === 0) return;
    const reqShots = getBoothLayout(newLayout).shots;
    const currentOrder = newOrder.length === reqShots ? newOrder : Array.from({ length: reqShots }, (_, i) => i % shotsToUse.length);
    const slotShots = currentOrder.map((i) => shotsToUse[i] || shotsToUse[0]);
    renderStripCanvas(slotShots, newColor, newFilter, newStickers, newTitle, newShowDate, newCrop, currentOrder, newLayout, newStyle);
  };

  // Move shot earlier or later in layout sequence
  const handleMoveShot = (slotIndex: number, direction: 'earlier' | 'later') => {
    const reqShots = getBoothLayout(frameType).shots;
    const currentOrder = shotOrder.length === reqShots ? [...shotOrder] : Array.from({ length: reqShots }, (_, i) => i);
    const targetIndex = direction === 'earlier' ? slotIndex - 1 : slotIndex + 1;
    if (targetIndex < 0 || targetIndex >= reqShots) return;

    const temp = currentOrder[slotIndex];
    currentOrder[slotIndex] = currentOrder[targetIndex];
    currentOrder[targetIndex] = temp;

    setShotOrder(currentOrder);
    setSelectedSlotIndex(targetIndex);
    reRenderWith(frameColor, filter, stickers, stripTitle, showDateStamp, cropAdjustments, currentOrder);
  };

  // Assign a specific photo from the captured pool to a frame slot
  const handleAssignShotToSlot = (slotIdx: number, photoIdx: number) => {
    const shotsToUse = rawCapturedShots.length > 0 ? rawCapturedShots : capturedShots;
    if (photoIdx < 0 || photoIdx >= shotsToUse.length) return;
    const reqShots = getBoothLayout(frameType).shots;
    const newOrder = shotOrder.length === reqShots ? [...shotOrder] : Array.from({ length: reqShots }, (_, i) => i % shotsToUse.length);
    newOrder[slotIdx] = photoIdx;
    setShotOrder(newOrder);
    reRenderWith(frameColor, filter, stickers, stripTitle, showDateStamp, cropAdjustments, newOrder);
  };

  // Auto-distribute or randomize photos into slots
  const handleAutoFillShots = () => {
    const shotsToUse = rawCapturedShots.length > 0 ? rawCapturedShots : capturedShots;
    if (shotsToUse.length === 0) return;
    const reqShots = getBoothLayout(frameType).shots;
    const newOrder = Array.from({ length: reqShots }, () => Math.floor(Math.random() * shotsToUse.length));
    setShotOrder(newOrder);
    reRenderWith(frameColor, filter, stickers, stripTitle, showDateStamp, cropAdjustments, newOrder);
  };

  // Change layout format in preview (Model 1 & multi-layout support)
  const handleChangeLayout = (newLayout: BoothLayout) => {
    setFrameType(newLayout);
    const shotsToUse = rawCapturedShots.length > 0 ? rawCapturedShots : capturedShots;
    const reqShots = getBoothLayout(newLayout).shots;
    const newOrder = Array.from({ length: reqShots }, (_, i) => i % (shotsToUse.length || 1));
    const newCrops = Array.from({ length: reqShots }, () => ({ zoom: 1, offsetX: 0, offsetY: 0 }));
    setShotOrder(newOrder);
    setCropAdjustments(newCrops);
    setSelectedSlotIndex(0);
    reRenderWith(frameColor, filter, stickers, stripTitle, showDateStamp, newCrops, newOrder, newLayout);
  };

  // Adjust zoom and pan offset for a photo slot
  const handleUpdateCrop = (slotIndex: number, update: Partial<PhotoCropAdjustment>) => {
    const shotsToUse = rawCapturedShots.length > 0 ? rawCapturedShots : capturedShots;
    const len = shotsToUse.length;
    const crops = cropAdjustments.length === len
      ? [...cropAdjustments]
      : Array.from({ length: len }, () => ({ zoom: 1, offsetX: 0, offsetY: 0 }));

    const current = crops[slotIndex] || { zoom: 1, offsetX: 0, offsetY: 0 };
    crops[slotIndex] = {
      zoom: update.zoom !== undefined ? Math.max(1, Math.min(3, Number(update.zoom.toFixed(2)))) : (current.zoom || 1),
      offsetX: update.offsetX !== undefined ? Math.max(-1, Math.min(1, Number(update.offsetX.toFixed(2)))) : (current.offsetX || 0),
      offsetY: update.offsetY !== undefined ? Math.max(-1, Math.min(1, Number(update.offsetY.toFixed(2)))) : (current.offsetY || 0),
    };

    setCropAdjustments(crops);
    reRenderWith(frameColor, filter, stickers, stripTitle, showDateStamp, crops, shotOrder);
  };

  const handleResetCrop = (slotIndex: number) => {
    handleUpdateCrop(slotIndex, { zoom: 1, offsetX: 0, offsetY: 0 });
  };

  // Add a sticker onto the strip
  const handleAddSticker = (s: { content: string; label: string; type: 'emoji' | 'badge'; color?: string }) => {
    const newSticker: PlacedSticker = {
      id: `stk_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
      content: s.content,
      label: s.label,
      type: s.type,
      color: s.color,
      x: 35 + ((stickers.length * 15) % 40),
      y: 18 + ((stickers.length * 18) % 65),
      scale: 1,
      rotation: Math.round((Math.random() * 24 - 12)),
    };
    const updated = [...stickers, newSticker];
    setStickers(updated);
    reRenderWith(frameColor, filter, updated);
  };

  // Remove a single sticker
  const handleRemoveSticker = (id: string, e: React.MouseEvent) => {
    e.stopPropagation();
    const updated = stickers.filter((s) => s.id !== id);
    setStickers(updated);
    reRenderWith(frameColor, filter, updated);
  };

  // Clear all stickers
  const handleClearStickers = () => {
    setStickers([]);
    reRenderWith(frameColor, filter, []);
  };

  // Pointer drag handling for interactive sticker repositioning
  const handleStickerPointerDown = (stickerId: string, e: React.PointerEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDraggingStickerId(stickerId);

    const container = stripPreviewRef.current;
    if (!container) return;

    const rect = container.getBoundingClientRect();

    const handlePointerMove = (moveEvent: PointerEvent) => {
      const relX = ((moveEvent.clientX - rect.left) / rect.width) * 100;
      const relY = ((moveEvent.clientY - rect.top) / rect.height) * 100;

      const clampedX = Math.max(5, Math.min(95, relX));
      const clampedY = Math.max(4, Math.min(96, relY));

      setStickers((prev) =>
        prev.map((s) => (s.id === stickerId ? { ...s, x: clampedX, y: clampedY } : s))
      );
    };

    const handlePointerUp = () => {
      window.removeEventListener('pointermove', handlePointerMove);
      window.removeEventListener('pointerup', handlePointerUp);
      setDraggingStickerId(null);

      // Re-bake canvas with updated sticker positions
      setStickers((current) => {
        reRenderWith(frameColor, filter, current);
        return current;
      });
    };

    window.addEventListener('pointermove', handlePointerMove);
    window.addEventListener('pointerup', handlePointerUp);
  };

  const handleDownloadStrip = async () => {
    if (renderingStrip) return;
    const shotsToUse = rawCapturedShots.length > 0 ? rawCapturedShots : capturedShots;
    const reqShots = getBoothLayout(frameType).shots;
    const currentOrder = shotOrder.length === reqShots ? shotOrder : Array.from({ length: reqShots }, (_, i) => i % (shotsToUse.length || 1));
    const slotShots = currentOrder.map((i) => shotsToUse[i] || shotsToUse[0]);
    const url = await renderStripCanvas(slotShots);
    if (!url || !sessionActive.current) return;
    const a = document.createElement('a');
    a.href = url;
    a.download = `cam-${designStyle}-${frameType}-${Date.now()}.png`;
    a.click();
  };

  // Effect for synchronized live animation playback on canvas
  useEffect(() => {
    if (!isOpen || (step !== 'preview' && step !== 'complete')) return;
    if (!isLivePreview || !liveCanvasRef.current) return;

    const shotsToUse = rawCapturedShots.length > 0 ? rawCapturedShots : capturedShots;
    if (shotsToUse.length === 0) return;

    const reqShots = getBoothLayout(frameType).shots;
    const currentOrder = shotOrder.length === reqShots ? shotOrder : Array.from({ length: reqShots }, (_, i) => i % (shotsToUse.length || 1));

    const slots = currentOrder.map((photoIdx, sIdx) => {
      const take = liveTakes[photoIdx];
      return {
        frames: take?.frameSnapshots && take.frameSnapshots.length > 0 ? take.frameSnapshots : [shotsToUse[photoIdx] || shotsToUse[0]],
        stillUrl: take?.stillDataUrl || shotsToUse[photoIdx] || '',
        crop: cropAdjustments[sIdx],
      };
    });

    const canvas = liveCanvasRef.current;
    const layout = getBoothLayout(frameType);
    canvas.width = Math.min(layout.width, 500);
    canvas.height = Math.round((canvas.width / layout.width) * layout.height);

    let active = true;
    createAnimatedStripPlayer(canvas, {
      slots,
      layout: frameType,
      style: designStyle,
      palette: frameColor,
      filter: FILTERS.find((f) => f.id === filter)?.css,
      title: stripTitle,
      date: showDateStamp
        ? new Date().toLocaleDateString(language === 'id' ? 'id-ID' : 'en-GB', {
            day: '2-digit',
            month: 'short',
            year: 'numeric',
          })
        : undefined,
      name: showDateStamp && user ? user.name : undefined,
      stickers,
      overlayUrl: overlayUrl || undefined,
      logoUrl: logoUrl || undefined,
      fps: 10,
    }).then((player) => {
      if (active) {
        livePlayerRef.current = player;
      } else {
        player.stop();
      }
    });

    return () => {
      active = false;
      if (livePlayerRef.current) {
        livePlayerRef.current.stop();
        livePlayerRef.current = null;
      }
    };
  }, [
    isLivePreview,
    step,
    isOpen,
    frameType,
    designStyle,
    frameColor,
    filter,
    stripTitle,
    showDateStamp,
    stickers,
    cropAdjustments,
    shotOrder,
    liveTakes,
    rawCapturedShots,
    capturedShots,
    language,
    user,
    overlayUrl,
    logoUrl,
  ]);

  const handleDownloadAnimatedGif = async () => {
    if (exportingLive) return;
    setExportingLive('gif');
    try {
      const shotsToUse = rawCapturedShots.length > 0 ? rawCapturedShots : capturedShots;
      const reqShots = getBoothLayout(frameType).shots;
      const currentOrder = shotOrder.length === reqShots ? shotOrder : Array.from({ length: reqShots }, (_, i) => i % (shotsToUse.length || 1));

      const slots = currentOrder.map((photoIdx, sIdx) => {
        const take = liveTakes[photoIdx];
        return {
          frames: take?.frameSnapshots && take.frameSnapshots.length > 0 ? take.frameSnapshots : [shotsToUse[photoIdx] || shotsToUse[0]],
          stillUrl: take?.stillDataUrl || shotsToUse[photoIdx] || '',
          crop: cropAdjustments[sIdx],
        };
      });

      const blob = await renderAnimatedStripGif({
        slots,
        layout: frameType,
        style: designStyle,
        palette: frameColor,
        filter: FILTERS.find((f) => f.id === filter)?.css,
        title: stripTitle,
        date: showDateStamp
          ? new Date().toLocaleDateString(language === 'id' ? 'id-ID' : 'en-GB', {
              day: '2-digit',
              month: 'short',
              year: 'numeric',
            })
          : undefined,
        name: showDateStamp && user ? user.name : undefined,
        stickers,
        overlayUrl: overlayUrl || undefined,
        logoUrl: logoUrl || undefined,
        scale: 0.35,
      });

      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cam-animated-${designStyle}-${frameType}-${Date.now()}.gif`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      console.error('Failed to export animated GIF:', err);
      setErrorMessage(t('Gagal membuat animasi GIF. Silakan coba kembali.'));
    } finally {
      setExportingLive(null);
    }
  };

  const handleDownloadAnimatedWebm = async () => {
    if (exportingLive) return;
    setExportingLive('webm');
    try {
      const shotsToUse = rawCapturedShots.length > 0 ? rawCapturedShots : capturedShots;
      const reqShots = getBoothLayout(frameType).shots;
      const currentOrder = shotOrder.length === reqShots ? shotOrder : Array.from({ length: reqShots }, (_, i) => i % (shotsToUse.length || 1));

      const slots = currentOrder.map((photoIdx, sIdx) => {
        const take = liveTakes[photoIdx];
        return {
          frames: take?.frameSnapshots && take.frameSnapshots.length > 0 ? take.frameSnapshots : [shotsToUse[photoIdx] || shotsToUse[0]],
          stillUrl: take?.stillDataUrl || shotsToUse[photoIdx] || '',
          crop: cropAdjustments[sIdx],
        };
      });

      const blob = await renderAnimatedStripWebm(
        {
          slots,
          layout: frameType,
          style: designStyle,
          palette: frameColor,
          filter: FILTERS.find((f) => f.id === filter)?.css,
          title: stripTitle,
          date: showDateStamp
            ? new Date().toLocaleDateString(language === 'id' ? 'id-ID' : 'en-GB', {
                day: '2-digit',
                month: 'short',
                year: 'numeric',
              })
            : undefined,
          name: showDateStamp && user ? user.name : undefined,
          stickers,
          overlayUrl: overlayUrl || undefined,
          logoUrl: logoUrl || undefined,
          scale: 0.5,
        },
        3000
      );

      const ext = blob.type.includes('gif') ? 'gif' : 'webm';
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = `cam-live-video-${designStyle}-${frameType}-${Date.now()}.${ext}`;
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch (err) {
      console.error('Failed to export live video clip:', err);
      setErrorMessage(t('Gagal membuat video animasi. Silakan coba kembali.'));
    } finally {
      setExportingLive(null);
    }
  };

  const handleFinishAndUnlock = () => {
    if (faceLinked) onSuccess?.();
    onClose();
  };

  // Auto-reset timer when in step === 'complete' (QR Code screen)
  useEffect(() => {
    if (!isOpen || step !== 'complete') return;
    const interval = setInterval(() => {
      setAutoResetSeconds((prev) => {
        if (prev <= 1) {
          clearInterval(interval);
          handleConfirmCancel();
          return 0;
        }
        return prev - 1;
      });
    }, 1000);
    return () => clearInterval(interval);
  }, [isOpen, step, handleConfirmCancel]);

  const handleFinalizeAndShowQr = async () => {
    if (finalizingSession) return;
    setFinalizingSession(true);
    setErrorMessage(null);

    try {
      const shotsToUse = rawCapturedShots.length > 0 ? rawCapturedShots : capturedShots;
      if (shotsToUse.length === 0) {
        throw new Error('Tidak ada foto yang tersedia untuk disimpan.');
      }

      const reqShots = getBoothLayout(frameType).shots;
      const currentOrder = shotOrder.length === reqShots ? shotOrder : Array.from({ length: reqShots }, (_, i) => i % shotsToUse.length);
      const slotShots = currentOrder.map((i) => shotsToUse[i] || shotsToUse[0]);

      let stripBase64 = finalStripUrl;
      if (!stripBase64) {
        stripBase64 = await renderStripCanvas(slotShots);
      }
      if (!stripBase64) {
        throw new Error('Gagal merender strip foto.');
      }

      // Generate animated GIF base64 if live takes exist
      let gifBase64: string | undefined;
      if (liveTakes.length > 0) {
        try {
          const slots = currentOrder.map((photoIdx, sIdx) => {
            const take = liveTakes[photoIdx];
            return {
              frames: take?.frames && take.frames.length > 0 ? take.frames : [shotsToUse[photoIdx] || shotsToUse[0]],
              stillUrl: take?.stillDataUrl || shotsToUse[photoIdx] || '',
              crop: cropAdjustments[sIdx],
            };
          });

          const blob = await renderAnimatedStripGif({
            slots,
            layout: frameType,
            style: designStyle,
            palette: frameColor,
            filter: FILTERS.find((f) => f.id === filter)?.css,
            title: stripTitle,
            date: showDateStamp
              ? new Date().toLocaleDateString(language === 'id' ? 'id-ID' : 'en-GB', {
                  day: '2-digit',
                  month: 'short',
                  year: 'numeric',
                })
              : undefined,
            name: showDateStamp && user ? user.name : undefined,
            stickers,
            overlayUrl: overlayUrl || undefined,
            logoUrl: logoUrl || undefined,
            scale: 0.35,
          });

          const reader = new FileReader();
          gifBase64 = await new Promise<string>((resolve, reject) => {
            reader.onloadend = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
          });
        } catch (e) {
          console.warn('Could not generate GIF for finalization:', e);
        }
      }

      const rawTakesPayload = shotsToUse.map((stillSrc, idx) => {
        const take = liveTakes[idx];
        return {
          index: idx,
          stillBase64: stillSrc,
          videoBase64: take?.stillDataUrl,
        };
      });

      const activeSessionId = sessionId || `camsess_${Date.now()}_${Math.random().toString(36).substring(2, 6)}`;

      const res = await finalizeBoothSession({
        sessionId: activeSessionId,
        mode,
        layout: frameType,
        style: designStyle,
        finalStripBase64: stripBase64,
        finalGifBase64: gifBase64,
        rawTakes: rawTakesPayload,
      });

      setQrClaimResult(res);
      setStep('complete');
      setAutoResetSeconds(60);

      try {
        confetti({
          particleCount: 120,
          spread: 80,
          origin: { y: 0.5 },
          colors: ['#5076AE', '#DDE9F8', '#223751', '#E64B32'],
        });
      } catch {}
    } catch (err: any) {
      console.error('Finalize session error:', err);
      setErrorMessage(err.message || t('Gagal menyimpan sesi foto. Silakan coba kembali.'));
    } finally {
      setFinalizingSession(false);
    }
  };

  if (!isOpen) return null;


  const stylePicker = <div className="booth-design-picker"><div className="booth-control-heading"><span>{t('Choose your frame story')}</span><small>{t('8 original CAM. designs')}</small></div><div className="booth-design-grid">{BOOTH_STYLES.map((design) => <button type="button" key={design.id} aria-pressed={designStyle === design.id} onClick={() => { setDesignStyle(design.id); setFrameColor(design.palette); }} className={designStyle === design.id ? 'is-selected' : ''}><BoothStylePreview styleId={design.id} /><span>{design.name}</span>{designStyle === design.id && <Check size={13} />}</button>)}</div></div>;

  const currentFilterObj = FILTERS.find((f) => f.id === filter);
  const minutes = Math.floor(sessionSecondsLeft / 60);
  const seconds = sessionSecondsLeft % 60;
  const formattedTimeout = `${String(minutes).padStart(2, '0')}:${String(seconds).padStart(2, '0')}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-ink/75 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={handleRequestClose}
    >
      <div
        ref={dialogRef} role="dialog" aria-modal="true" aria-label={t("CAM. Photo Booth")} className="cam-booth-dialog relative w-full max-w-5xl max-h-[94vh] overflow-y-auto rounded-md bg-paper border border-divider shadow-photo-lift p-5 sm:p-7 flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Flash overlay */}
        {flash && <div className="fixed inset-0 bg-white z-50 animate-flash pointer-events-none" />}

        {/* Top Header */}
        <div className="flex items-center justify-between pb-4 border-b border-divider">
          <div className="flex items-center gap-3">
            <span className="w-6 h-6 rounded-xs bg-ink text-paper font-mono text-xs font-bold flex items-center justify-center">
              01
            </span>
            <div>
              <div className="flex items-center gap-2">
                <h2 className="text-base sm:text-lg font-black text-ink tracking-tight uppercase">
                  {t("CAM. Photo Booth")}
                </h2>
                <span className="editorial-caption text-vermilion font-bold text-[9px] px-1.5 py-0.5 border border-vermilion/40 rounded-xs">
                  {mode === 'MODEL_2' ? t("Model 2: Fixed Slot") : t("Model 1: Burst Time")}
                </span>
              </div>
              <p className="text-xs text-ink-muted">
                {mode === 'MODEL_2'
                  ? t("Format terbatas dengan fitur retake. Desain frame dipilih di akhir.")
                  : t("Foto bebas sebanyak-banyaknya sampai waktu habis. Desain frame di akhir.")}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 sm:gap-3">
            {/* Session Timeout Badge */}
            <div
              className={`flex items-center gap-1.5 px-2.5 py-1 rounded-xs border text-xs font-mono font-bold transition-colors ${
                sessionSecondsLeft < 60
                  ? 'bg-vermilion-light border-vermilion text-vermilion animate-pulse'
                  : 'bg-paper-pure border-divider text-ink'
              }`}
              title={t("Session Timer")}
            >
              <Clock className={`w-3.5 h-3.5 ${sessionSecondsLeft < 60 ? 'text-vermilion' : 'text-ink-muted'}`} />
              <span>{formattedTimeout}</span>
            </div>

            {/* Cancel Session Button */}
            <button
              type="button"
              onClick={handleRequestClose}
              className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-xs border border-red-200 bg-red-50 hover:bg-red-100 text-red-600 text-xs font-semibold transition-colors"
              aria-label={t("Batalkan sesi")}
              title={t("Batalkan sesi foto")}
            >
              <X className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{t("Batalkan sesi")}</span>
            </button>
          </div>
        </div>

        {/* Error Notification */}
        {errorMessage && (
          <div className="mt-4 p-3 rounded-xs bg-vermilion-light border border-vermilion-border text-vermilion text-xs flex items-center justify-between">
            <div className="flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{t(errorMessage)}</span>
            </div>
            <button
              onClick={() => {
                setErrorMessage(null);
                setStep('configure');
                startCamera();
                if (sessionSecondsLeft <= 0) setSessionSecondsLeft(SESSION_TIMEOUT_SECONDS);
              }}
              className="ml-3 px-2 py-0.5 rounded-xs bg-vermilion text-white font-bold text-[11px] uppercase"
            >
              {t("Retry")}
            </button>
          </div>
        )}

        {/* Step 1: Configuration & Live Camera */}
        {step === 'configure' && (
          <div className="mt-6 grid grid-cols-1 md:grid-cols-12 gap-6 flex-1">
            {/* Live Camera Viewport */}
            <div className="md:col-span-7 flex flex-col">
              <div className="relative aspect-[4/3] w-full rounded-xs overflow-hidden bg-ink border border-divider flex items-center justify-center shadow-inner">
                <video
                  ref={setVideoRef}
                  onLoadedData={() => setCameraReady(true)}
                  autoPlay
                  playsInline
                  muted
                  className="w-full h-full object-cover scale-x-[-1]"
                  style={{ filter: currentFilterObj?.css }}
                />

                {/* Booth Shutter Guide */}
                <div className="absolute inset-0 border-2 border-white/20 rounded-xs pointer-events-none" />
                <div className="absolute top-3 left-3 px-2.5 py-1 rounded-xs bg-ink/75 text-[10px] font-mono font-bold text-white flex items-center gap-1.5 border border-white/10">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>{t(cameraReady ? "Camera ready" : "Waiting for camera")}</span>
                </div>
              </div>

              <div className="face-consent mt-3">
                <label className="flex items-start gap-2 text-xs text-ink cursor-pointer">
                  <input
                    type="checkbox"
                    checked={faceConsent}
                    onChange={(event) => setFaceConsent(event.target.checked)}
                    className="mt-0.5 accent-vermilion"
                  />
                  <span>
                    {t('I understand that my first photo will be sent for face matching and my facial data will be linked to my profile.')}
                  </span>
                </label>
              </div>

              {/* Start Capture Button */}
              {mode === 'MODEL_1' ? (
                <button
                  onClick={startModel1BurstCapture}
                  disabled={!faceConsent || !cameraReady}
                  className="btn-vermilion disabled:opacity-50 disabled:cursor-not-allowed mt-4 w-full py-3.5 justify-center text-xs uppercase tracking-wider font-bold"
                >
                  <Camera className="w-4 h-4" />
                  <span>{t("Mulai Sesi Shutter Bebas (60s)")}</span>
                </button>
              ) : (
                <button
                  onClick={startCaptureSequence}
                  disabled={!faceConsent || !cameraReady}
                  className="btn-vermilion disabled:opacity-50 disabled:cursor-not-allowed mt-4 w-full py-3.5 justify-center text-xs uppercase tracking-wider font-bold"
                >
                  <Camera className="w-4 h-4" />
                  <span>
                    {t("Mulai Sesi Terpandu")} ({totalShotsRequired} {t("Takes")})
                  </span>
                </button>
              )}
            </div>

            {/* Customization / Mode Guidelines Card */}
            {mode === 'MODEL_1' ? (
              <div className="md:col-span-5 flex flex-col gap-4 bg-paper-pure p-5 rounded-xs border border-divider">
                <div className="pb-3 border-b border-divider">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-xs bg-ink text-white text-[10px] font-mono font-bold uppercase">
                      {t("Model 1")}
                    </span>
                    <span className="editorial-caption text-vermilion font-bold text-xs uppercase">
                      {t("Burst Time-Attack")}
                    </span>
                  </div>
                  <h3 className="text-sm font-black text-ink mt-2">
                    {t("Foto Bebas Sebanyak-banyaknya")}
                  </h3>
                  <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                    {t("Ambil foto sebanyak-banyaknya sebelum timer habis")}
                  </p>
                </div>

                <div className="space-y-3 text-xs text-ink">
                  <div className="flex items-start gap-2.5 p-3 rounded-xs bg-paper border border-divider">
                    <Clock className="w-4 h-4 text-vermilion shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold block">{t("Sesi 1: Pengambilan Foto")} (60s)</span>
                      <span className="text-ink-muted text-[11px] leading-relaxed">
                        {t("Gunakan tombol Jepret atau tekan tombol Spasi pada keyboard. Anda juga bisa mengaktifkan Auto-Shutter setiap 4 detik.")}
                      </span>
                    </div>
                  </div>

                  <div className="flex items-start gap-2.5 p-3 rounded-xs bg-paper border border-divider">
                    <Palette className="w-4 h-4 text-accent shrink-0 mt-0.5" />
                    <div>
                      <span className="font-bold block">{t("Sesi 2: Kustomisasi & Desain")} (120s)</span>
                      <span className="text-ink-muted text-[11px] leading-relaxed">
                        {t("Pilih format layout favoritmu, susun foto terbaik ke slot frame, pilih filter studio, dan tambahkan stiker di akhir.")}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="p-3 rounded-xs bg-[#DDE9F8]/40 border border-[#A7BEDC]/50 text-xs text-[#223751] mt-auto">
                  <p className="font-bold text-[11px] flex items-center gap-1.5 text-accent">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{t("Desain Frame di Akhir")}</span>
                  </p>
                  <p className="text-[10px] text-ink-muted mt-1">
                    {t("Seluruh pilihan frame, tema warna, dan layout foto akan ditentukan setelah sesi foto selesai.")}
                  </p>
                </div>
              </div>
            ) : (
              <div className="md:col-span-5 flex flex-col gap-4 bg-paper-pure p-5 rounded-xs border border-divider">
                <div className="pb-3 border-b border-divider">
                  <div className="flex items-center gap-2">
                    <span className="px-2 py-0.5 rounded-xs bg-ink text-white text-[10px] font-mono font-bold uppercase">
                      {t("Model 2")}
                    </span>
                    <span className="editorial-caption text-vermilion font-bold text-xs uppercase">
                      {t("Fixed-Slot Guided")}
                    </span>
                  </div>
                  <h3 className="text-sm font-black text-ink mt-2">
                    {t("Pilih Layout Foto Diawal")}
                  </h3>
                  <p className="text-xs text-ink-muted mt-1 leading-relaxed">
                    {t("Layout menentukan jumlah foto yang akan diambil. Setiap foto dapat ditinjau dan diambil ulang (retake) jika kurang pas.")}
                  </p>
                </div>

                {/* 1. Choose Frame Layout */}
                <div>
                  <div className="flex items-center justify-between mb-2">
                    <label className="editorial-caption text-ink font-bold block">
                      {t("1. Format Layout")}
                    </label>
                    <span className="text-[10px] text-ink-muted font-mono font-bold">
                      {totalShotsRequired} {t("foto")}
                    </span>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                    {BOOTH_LAYOUTS.map((layout) => ({
                      id: layout.id,
                      label: t(layout.name),
                      desc: `${layout.shots} ${t('Foto')}`,
                    })).map((f) => (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => setFrameType(f.id as FrameType)}
                        className={`p-2.5 rounded-xs text-left border transition-all ${
                          frameType === f.id
                            ? 'bg-paper border-ink text-ink font-bold ring-1 ring-ink shadow-xs'
                            : 'bg-paper-pure border-divider text-ink-muted hover:text-ink'
                        }`}
                      >
                        <span className="block text-xs font-bold">{t(f.label)}</span>
                        <span className="block text-[10px] text-ink-muted mt-0.5">{t(f.desc)}</span>
                      </button>
                    ))}
                  </div>
                </div>

                <div className="p-3 rounded-xs bg-[#DDE9F8]/40 border border-[#A7BEDC]/50 text-xs text-[#223751] mt-auto">
                  <p className="font-bold text-[11px] flex items-center gap-1.5 text-accent">
                    <Sparkles className="w-3.5 h-3.5" />
                    <span>{t("Desain Frame di Akhir")}</span>
                  </p>
                  <p className="text-[10px] text-ink-muted mt-1">
                    {t("Tema warna frame, stiker, filter studio, dan caption akan dipilih di akhir sesi setelah semua foto selesai.")}
                  </p>
                </div>
              </div>
            )}
          </div>
        )}

        {/* Step 2: Live Capturing for Model 1 (Burst Mode) */}
        {step === 'capturing' && mode === 'MODEL_1' && (
          <div className="mt-6 flex flex-col items-center">
            {/* Live Camera Viewport */}
            <div className="relative aspect-[4/3] max-w-xl w-full rounded-xs overflow-hidden bg-ink border border-divider shadow-photo-lift flex items-center justify-center">
              <video
                ref={setVideoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover scale-x-[-1]"
                style={{ filter: currentFilterObj?.css }}
              />

              {/* Shutter Guide overlay */}
              <div className="absolute inset-0 border-2 border-white/20 rounded-xs pointer-events-none" />

              {/* Live Status Indicators on Top */}
              <div className="absolute top-3 inset-x-3 flex items-center justify-between pointer-events-none">
                <div className="px-2.5 py-1 rounded-xs bg-ink/80 text-[11px] font-mono font-bold text-white flex items-center gap-2 border border-white/10 shadow-sm">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>{t("Live Shutter")}</span>
                  {autoBurstEnabled && (
                    <span className="text-amber-400 font-bold ml-1">
                      [{t("Auto 4s")}]
                    </span>
                  )}
                </div>

                <div className="px-2.5 py-1 rounded-xs bg-vermilion text-[11px] font-mono font-bold text-white shadow-sm flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5" />
                  <span>{rawCapturedShots.length} {t("foto terambil")}</span>
                </div>
              </div>
            </div>

            {/* Model 1 Shutter & Controls Bar */}
            <div className="mt-5 w-full max-w-xl flex flex-col gap-3">
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-3 items-center">
                {/* Big Shutter Button */}
                <button
                  type="button"
                  onClick={snapPhotoModel1}
                  className="sm:col-span-5 btn-vermilion w-full justify-center py-3 text-xs uppercase tracking-wider font-bold shadow-sm"
                  title={t("Tekan Spasi di keyboard atau klik untuk mengambil foto")}
                >
                  <Camera className="w-4 h-4" />
                  <span>{t("Jepret Foto")}</span>
                  <span className="text-[10px] opacity-80 font-normal font-mono">(Spasi)</span>
                </button>

                {/* Auto Shutter Toggle */}
                <button
                  type="button"
                  onClick={toggleAutoBurst}
                  className={`sm:col-span-4 w-full py-3 px-3 rounded-xs border text-xs font-bold flex items-center justify-center gap-2 transition-colors ${
                    autoBurstEnabled
                      ? 'bg-amber-500 border-amber-600 text-white shadow-sm'
                      : 'bg-paper hover:bg-paper-dark border-divider text-ink'
                  }`}
                >
                  <Clock className="w-4 h-4" />
                  <span>{autoBurstEnabled ? t("Auto Shutter Aktif") : t("Auto Shutter 4s")}</span>
                </button>

                {/* Finish Capture Button */}
                <button
                  type="button"
                  onClick={finishModel1Capture}
                  disabled={rawCapturedShots.length === 0}
                  className="sm:col-span-3 btn-secondary disabled:opacity-40 disabled:cursor-not-allowed w-full justify-center py-3 text-xs uppercase tracking-wider font-bold"
                >
                  <span>{t("Selesai")}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>

              {/* Real-time Thumbnails Tray */}
              {rawCapturedShots.length > 0 && (
                <div className="mt-2 p-3 bg-paper-pure rounded-xs border border-divider">
                  <div className="flex items-center justify-between pb-2 mb-2 border-b border-divider text-xs">
                    <span className="font-bold text-ink">
                      {t("Semua Foto yang Diambil")} ({rawCapturedShots.length})
                    </span>
                    <span className="text-[10px] text-ink-muted">
                      {t("Pilih layout & susun di langkah berikutnya")}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 overflow-x-auto pb-1 max-w-full">
                    {rawCapturedShots.map((shot, idx) => {
                      const take = liveTakes[idx];
                      const isHovered = previewingLiveIndex === idx;

                      return (
                        <div
                          key={idx}
                          onMouseEnter={() => setPreviewingLiveIndex(idx)}
                          onMouseLeave={() => setPreviewingLiveIndex(null)}
                          className="relative w-16 h-12 shrink-0 rounded-xs overflow-hidden border border-divider shadow-2xs group cursor-pointer"
                          title={take?.videoClipUrl ? t("Hover untuk memutar live clip") : undefined}
                        >
                          {isHovered && take?.videoClipUrl ? (
                            <video
                              src={take.videoClipUrl}
                              autoPlay
                              loop
                              muted
                              playsInline
                              className="w-full h-full object-cover"
                            />
                          ) : (
                            <img
                              src={shot}
                              alt={`Take ${idx + 1}`}
                              className="w-full h-full object-cover"
                            />
                          )}
                          <span className="absolute bottom-0.5 right-0.5 px-1 bg-ink/80 text-white text-[9px] font-mono rounded-xs font-bold">
                            #{idx + 1}
                          </span>
                          {take?.videoClipUrl && (
                            <span className="absolute top-0.5 left-0.5 px-1 bg-accent text-white text-[7px] font-mono rounded-xs font-bold">
                              LIVE
                            </span>
                          )}
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          </div>
        )}

        {/* Step 2: Live Capturing Countdown for Model 2 (Fixed Slot Guided) */}
        {step === 'capturing' && mode === 'MODEL_2' && (
          <div className="mt-8 flex flex-col items-center justify-center py-6">
            <div className="relative aspect-[4/3] max-w-lg w-full rounded-xs overflow-hidden bg-ink border border-divider flex items-center justify-center shadow-photo-lift">
              <video
                ref={setVideoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover scale-x-[-1]"
                style={{ filter: currentFilterObj?.css }}
              />

              {countdown !== null && (
                <div className="absolute inset-0 bg-ink/50 backdrop-blur-xs flex flex-col items-center justify-center text-paper">
                  <span className="text-8xl sm:text-9xl font-black tracking-tight animate-ping font-mono">
                    {countdown}
                  </span>
                  <span className="editorial-caption text-vermilion font-bold tracking-widest mt-4">
                    {t("TAKE")} {currentShotIndex + 1} {t("OF")} {totalShotsRequired}
                  </span>
                </div>
              )}
            </div>

            {/* Shots Progress Indicator */}
            <div className="mt-6 flex items-center gap-2">
              {Array.from({ length: totalShotsRequired }).map((_, i) => (
                <div
                  key={i}
                  className={`w-3 h-3 rounded-xs transition-all ${
                    i < capturedShots.length
                      ? 'bg-vermilion scale-110'
                      : i === currentShotIndex
                      ? 'bg-ink animate-pulse'
                      : 'bg-divider'
                  }`}
                />
              ))}
            </div>
            <p className="editorial-caption text-ink-muted mt-2">{t("SMILE FOR THE SHUTTER 📸")}</p>
            {showPoseGuidance && poseGuides.length > 0 && (
              <div className="mt-3 px-3 py-1.5 rounded-full bg-paper border border-divider text-xs text-ink font-medium flex items-center gap-1.5 shadow-2xs">
                <span>💡</span>
                <span className="text-ink-muted">{t("Pose idea")}:</span>
                <span className="font-semibold text-ink">
                  {t(poseGuides[currentShotIndex % poseGuides.length])}
                </span>
              </div>
            )}
          </div>
        )}

        {/* Step 3: CONFIRM SHOT & RETAKE (Per-shot confirmation) */}
        {step === 'confirm-shot' && pendingShot && (
          <div className="mt-6 flex flex-col items-center py-4">
            <div className="w-full max-w-2xl bg-paper-pure rounded-md border border-divider p-5 sm:p-6 shadow-photo">
              {/* Header for Confirmation */}
              <div className="flex items-center justify-between pb-3 border-b border-divider mb-4">
                <div>
                  <span className="editorial-caption text-vermilion font-bold tracking-wider">
                    {t("TAKE")} {currentShotIndex + 1} {t("OF")} {totalShotsRequired}
                  </span>
                  <h3 className="text-lg font-black text-ink tracking-tight mt-0.5">
                    {t("Take Confirmation")}
                  </h3>
                </div>
                <div className="flex items-center gap-1.5 px-2.5 py-1 rounded-xs bg-emerald-50 text-emerald-700 border border-emerald-200 text-xs font-bold">
                  <CheckCircle2 className="w-3.5 h-3.5" />
                  <span>{t("Shot Captured")}</span>
                </div>
              </div>

              {/* Photo Preview & Live Mini Guide Side-by-Side */}
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-5 items-start">
                {/* Captured Photo */}
                <div className="sm:col-span-7 flex flex-col">
                  <div className="relative aspect-[4/3] w-full rounded-xs overflow-hidden border border-divider shadow-photo bg-ink">
                    <img
                      src={pendingShot}
                      alt={`Take ${currentShotIndex + 1}`}
                      className="w-full h-full object-cover"
                    />
                    <div className="absolute bottom-2 left-2 px-2 py-0.5 bg-ink/80 text-paper text-[10px] font-mono rounded-xs font-bold">
                      {t("PREVIEW")} #{currentShotIndex + 1}
                    </div>
                  </div>
                </div>

                {/* Live Camera View & Controls */}
                <div className="sm:col-span-5 flex flex-col gap-3">
                  {/* Live Camera Thumbnail to see pose for next shot */}
                  <div className="relative aspect-[4/3] w-full rounded-xs overflow-hidden bg-ink border border-divider shadow-inner">
                    <video
                      ref={setVideoRef}
                      autoPlay
                      playsInline
                      muted
                      className="w-full h-full object-cover scale-x-[-1]"
                      style={{ filter: currentFilterObj?.css }}
                    />
                    <div className="absolute top-2 left-2 px-1.5 py-0.5 rounded-xs bg-ink/80 text-[9px] font-mono font-bold text-white flex items-center gap-1">
                      <span className="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse" />
                      <span>{t("LIVE CAMERA")}</span>
                    </div>
                  </div>

                  <div className="p-2.5 bg-paper rounded-xs border border-divider text-xs text-ink-muted leading-relaxed">
                    <p className="font-semibold text-ink text-[11px] mb-0.5">
                      {t("Review your pose. Happy with this shot, or want to retake?")}
                    </p>
                    <p className="text-[10px]">
                      {currentShotIndex + 1 < totalShotsRequired
                        ? `${totalShotsRequired - (currentShotIndex + 1)} ${t("takes remaining.")}`
                        : t("This is your final shot!")}
                    </p>
                    {showPoseGuidance && poseGuides.length > 0 && currentShotIndex + 1 < totalShotsRequired && (
                      <p className="text-[10px] text-accent mt-1.5 flex items-center gap-1 font-medium">
                        <span>💡 {t("Next pose idea")}:</span>
                        <span>{t(poseGuides[(currentShotIndex + 1) % poseGuides.length])}</span>
                      </p>
                    )}
                  </div>

                  {/* Action Buttons: Retake vs Confirm/Next */}
                  <div className="flex flex-col gap-2 pt-1">
                    <button
                      type="button"
                      onClick={handleRetakeCurrentShot}
                      className="w-full flex items-center justify-center gap-2 px-3 py-2 bg-paper hover:bg-paper-dark border border-divider hover:border-ink/40 text-ink rounded-xs text-xs font-bold transition-colors"
                    >
                      <RefreshCw className="w-3.5 h-3.5 text-ink-muted" />
                      <span>{t("Retake This Shot")}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleConfirmCurrentShot}
                      className="btn-vermilion w-full justify-center py-2.5 text-xs uppercase tracking-wider font-bold"
                    >
                      {currentShotIndex + 1 < totalShotsRequired ? (
                        <>
                          <span>{t("Next Photo")}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </>
                      ) : (
                        <>
                          <span>{t("Finish & Create Strip")}</span>
                          <Check className="w-3.5 h-3.5" />
                        </>
                      )}
                    </button>
                  </div>
                </div>
              </div>

              {/* Progress Indicator */}
              <div className="mt-5 pt-3 border-t border-divider flex items-center justify-between text-xs text-ink-muted">
                <span className="font-mono text-[11px]">
                  {t("Progress")}: {currentShotIndex + 1} / {totalShotsRequired}
                </span>
                <div className="flex items-center gap-1.5">
                  {Array.from({ length: totalShotsRequired }).map((_, i) => (
                    <div
                      key={i}
                      className={`w-2.5 h-2.5 rounded-xs transition-all ${
                        i <= currentShotIndex ? 'bg-vermilion' : 'bg-divider'
                      }`}
                    />
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Step 4: Preview Strip & FULL STUDIO CUSTOMIZER (Stickers, Colors, Filter, Title) */}
        {step === 'preview' && (
          <div className="mt-6 grid grid-cols-1 lg:grid-cols-12 gap-8 items-start py-2">
            {/* Left Column: Interactive Photo Strip Canvas with Draggable Stickers */}
            <div className="lg:col-span-5 flex flex-col items-center">
              {/* Still vs Live Motion Toggle */}
              <div className="flex items-center gap-1 p-1 bg-paper rounded-xs border border-divider mb-3">
                <button
                  type="button"
                  onClick={() => setIsLivePreview(false)}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-xs text-xs font-bold transition-all ${
                    !isLivePreview
                      ? 'bg-paper-pure text-ink shadow-xs border border-divider/60'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                >
                  <Camera className="w-3.5 h-3.5" />
                  <span>{t("Still Photo")}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setIsLivePreview(true)}
                  disabled={liveTakes.length === 0}
                  className={`flex items-center gap-1.5 px-3 py-1 rounded-xs text-xs font-bold transition-all disabled:opacity-40 disabled:cursor-not-allowed ${
                    isLivePreview
                      ? 'bg-vermilion text-white shadow-xs'
                      : 'text-ink-muted hover:text-ink'
                  }`}
                  title={liveTakes.length === 0 ? t("Live clips tidak tersedia") : t("Lihat animasi bergerak")}
                >
                  <Film className="w-3.5 h-3.5" />
                  <span>{t("Live Motion (Animasi)")}</span>
                  {liveTakes.length > 0 && (
                    <span className="w-1.5 h-1.5 rounded-full bg-emerald-400 animate-pulse" />
                  )}
                </button>
              </div>

              <div
                ref={stripPreviewRef}
                className="relative rounded-xs overflow-hidden shadow-photo-lift border border-divider max-h-[66vh] select-none touch-none"
              >
                {/* Live Canvas or Static Strip Image */}
                {isLivePreview ? (
                  <canvas
                    ref={liveCanvasRef}
                    className="max-h-[66vh] max-w-full w-auto object-contain block"
                  />
                ) : (
                  finalStripUrl && (
                    <img
                      src={baseStripUrl || finalStripUrl}
                      alt={t("CAM. Photo Strip")}
                      className="max-h-[66vh] max-w-full w-auto object-contain pointer-events-none block"
                    />
                  )
                )}

                {/* Interactive Stickers Overlay */}
                {!isLivePreview && (
                  <div className="absolute inset-0 pointer-events-auto">
                    {stickers.map((stk) => (
                      <div
                        key={stk.id}
                        onPointerDown={(e) => handleStickerPointerDown(stk.id, e)}
                        style={{
                          position: 'absolute',
                          left: `${stk.x}%`,
                          top: `${stk.y}%`,
                          transform: `translate(-50%, -50%) rotate(${stk.rotation}deg) scale(${stk.scale})`,
                          cursor: draggingStickerId === stk.id ? 'grabbing' : 'grab',
                          zIndex: draggingStickerId === stk.id ? 40 : 20,
                          fontSize: `${previewWidth / 440 * (stk.type === 'emoji' ? 36 : 12)}px`,
                        }}
                        className="group p-1 select-none flex items-center justify-center transition-transform hover:scale-110"
                        title={t("Drag to reposition sticker")}
                      >
                        {stk.type === 'emoji' ? (
                          <span className="leading-none">
                            {stk.content}
                          </span>
                        ) : (
                          <span
                            style={{ backgroundColor: stk.color || '#E64B32' }}
                            className="px-2 py-0.5 rounded-xs text-white text-[11px] font-black uppercase tracking-wider shadow-sm"
                          >
                            {stk.content}
                          </span>
                        )}

                        {/* Small Remove button on hover */}
                        <button
                          type="button"
                          onClick={(e) => handleRemoveSticker(stk.id, e)}
                          className="opacity-0 group-hover:opacity-100 transition-opacity absolute -top-2 -right-2 w-4 h-4 rounded-full bg-ink text-white flex items-center justify-center text-[10px] shadow-sm hover:bg-vermilion"
                          aria-label={t("Remove sticker")}
                        >
                          ×
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {stickers.length > 0 && (
                <p className="editorial-caption text-ink-muted text-[10px] mt-2 flex items-center gap-1">
                  <span>💡</span>
                  <span>{t("Click and drag stickers on the strip to adjust position.")}</span>
                </p>
              )}
            </div>

            {/* Right Column: Customization Studio Drawer */}
            <div className="lg:col-span-7 flex flex-col justify-between h-full bg-paper-pure rounded-md border border-divider p-5 sm:p-6 shadow-photo">
              <div>
                {/* Status banner */}
                {isProcessingAI ? (
                  <div className="p-3.5 mb-4 rounded-xs bg-paper border border-divider flex items-center gap-3">
                    <RefreshCw className="w-5 h-5 text-vermilion animate-spin shrink-0" />
                    <div>
                      <h4 className="text-xs font-bold text-ink uppercase tracking-tight">
                        {t("Preparing your photo gallery…")}
                      </h4>
                      <p className="text-[11px] text-ink-muted">
                        {t("Linking your photo so you can easily find your moments in the gallery.")}
                      </p>
                    </div>
                  </div>
                ) : (
                  <div className="flex items-center justify-between pb-3 mb-4 border-b border-divider">
                    <div className="flex items-center gap-2 text-vermilion">
                      <CheckCircle2 className="w-4 h-4" />
                      <h4 className="text-sm font-black uppercase tracking-tight">
                        {t(faceLinked ? "Face Successfully Linked!" : "Your photo strip is ready")}
                      </h4>
                    </div>
                    <span className="editorial-caption text-ink-muted text-[11px]">
                      {t("Studio Customizer")}
                    </span>
                  </div>
                )}

                {/* Navigation Tabs for Customization */}
                <div className="flex items-center gap-1.5 p-1 bg-paper rounded-xs border border-divider mb-4 overflow-x-auto">
                  {[
                    { id: 'frame', label: t("Frame Theme"), icon: Palette },
                    { id: 'adjust', label: t("Reorder & Crop"), icon: Move },
                    { id: 'stickers', label: t("Add Stickers"), icon: Smile },
                    { id: 'filter', label: t("Studio Filters"), icon: Sliders },
                    { id: 'text', label: t("Custom Tagline / Title"), icon: Type },
                  ].map((tab) => {
                    const Icon = tab.icon;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => setActiveCustomTab(tab.id as any)}
                        className={`flex-1 flex items-center justify-center gap-1.5 py-1.5 px-2 rounded-xs text-xs font-bold transition-all whitespace-nowrap ${
                          activeCustomTab === tab.id
                            ? 'bg-paper-pure text-ink shadow-xs border border-divider/60'
                            : 'text-ink-muted hover:text-ink'
                        }`}
                      >
                        <Icon className="w-3.5 h-3.5 shrink-0" />
                        <span className="booth-tab-label">{tab.label}</span>
                      </button>
                    );
                  })}
                </div>

                {/* TAB 1: FRAME THEME & COLOR */}
                {activeCustomTab === 'frame' && (
                  <div className="space-y-4 animate-in fade-in duration-100">
                    {/* For Model 1, layout can be changed at the end! */}
                    {mode === 'MODEL_1' && (
                      <div>
                        <div className="flex items-center justify-between mb-2">
                          <label className="editorial-caption text-ink font-bold block">
                            {t("1. Format Layout Frame")}
                          </label>
                          <span className="text-[10px] text-ink-muted font-mono font-bold">
                            {totalShotsRequired} {t("foto")}
                          </span>
                        </div>
                        <div className="grid grid-cols-3 sm:grid-cols-5 gap-1.5">
                          {BOOTH_LAYOUTS.map((layout) => ({
                            id: layout.id,
                            label: t(layout.name),
                            desc: `${layout.shots} ${t('Foto')}`,
                          })).map((f) => (
                            <button
                              key={f.id}
                              type="button"
                              onClick={() => handleChangeLayout(f.id as BoothLayout)}
                              className={`p-2 rounded-xs text-left border transition-all ${
                                frameType === f.id
                                  ? 'bg-paper border-ink text-ink font-bold ring-1 ring-ink shadow-xs'
                                  : 'bg-paper-pure border-divider text-ink-muted hover:text-ink'
                              }`}
                            >
                              <span className="block text-[11px] font-bold">{t(f.label)}</span>
                              <span className="block text-[9px] text-ink-muted">{t(f.desc)}</span>
                            </button>
                          ))}
                        </div>
                      </div>
                    )}

                    {stylePicker}

                    <div>
                      <label className="editorial-caption text-ink font-bold block mb-2">
                        {t("Select Frame Theme Color")}
                      </label>
                      <div className="grid grid-cols-3 sm:grid-cols-5 gap-2">
                        {FRAME_COLORS.map((c) => (
                          <button
                            key={c.id}
                            type="button"
                            onClick={() => {
                              setFrameColor(c);
                              reRenderWith(c, filter, stickers, stripTitle, showDateStamp);
                            }}
                            className={`p-2 rounded-xs border text-left transition-all flex flex-col gap-1.5 ${
                              frameColor.id === c.id
                                ? 'border-ink bg-paper shadow-xs ring-1 ring-ink'
                                : 'border-divider hover:border-ink/30 bg-paper-pure'
                            }`}
                          >
                            <div
                              style={{ backgroundColor: c.bg }}
                              className="w-full h-5 rounded-xs border border-divider/60 shadow-xs"
                            />
                            <span className="text-[10px] font-bold text-ink truncate">{t(c.name)}</span>
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB: REORDER & CROP */}
                {activeCustomTab === 'adjust' && (
                  <div className="space-y-4 animate-in fade-in duration-100">
                    <div>
                      <div className="flex items-center justify-between mb-2">
                        <div>
                          <label className="editorial-caption text-ink font-bold block">
                            {t("1. Susunan Foto ke Slot Frame")}
                          </label>
                          <span className="text-[10px] text-ink-muted">
                            {t("Pilih slot kartu, lalu pilih foto dari koleksi di bawah.")}
                          </span>
                        </div>
                        {rawCapturedShots.length > 0 && (
                          <button
                            type="button"
                            onClick={handleAutoFillShots}
                            className="inline-flex items-center gap-1 px-2 py-1 rounded-xs bg-paper border border-divider hover:border-ink text-ink text-[10px] font-bold transition-colors"
                            title={t("Acak susunan foto ke slot")}
                          >
                            <Shuffle className="w-3 h-3 text-vermilion" />
                            <span>{t("Acak Foto")}</span>
                          </button>
                        )}
                      </div>

                      {/* Slot Selector & Reorder Cards */}
                      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                        {Array.from({ length: totalShotsRequired }).map((_, slotIdx) => {
                          const shotsToUse = rawCapturedShots.length > 0 ? rawCapturedShots : capturedShots;
                          const actualShotIdx = shotOrder[slotIdx] ?? (slotIdx % (shotsToUse.length || 1));
                          const shotSrc = shotsToUse[actualShotIdx] || shotsToUse[0];
                          const isSelected = selectedSlotIndex === slotIdx;

                          return (
                            <div
                              key={slotIdx}
                              onClick={() => setSelectedSlotIndex(slotIdx)}
                              className={`p-1.5 rounded-xs border transition-all cursor-pointer flex flex-col justify-between ${
                                isSelected
                                  ? 'bg-paper border-ink ring-2 ring-ink shadow-xs'
                                  : 'bg-paper-pure border-divider hover:border-ink/40'
                              }`}
                            >
                              <div className="flex items-center justify-between pb-1 text-[10px] font-mono font-bold text-ink">
                                <span>{t("Slot")} {slotIdx + 1}</span>
                                <span className="text-ink-muted text-[9px] font-normal">#{actualShotIdx + 1}</span>
                              </div>

                              <div className="relative aspect-[4/3] w-full rounded-xs overflow-hidden bg-ink/10 border border-divider/60 mb-1.5">
                                {shotSrc ? (
                                  <img
                                    src={shotSrc}
                                    alt={`Slot ${slotIdx + 1}`}
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <div className="w-full h-full flex items-center justify-center text-ink-muted text-[10px]">
                                    -
                                  </div>
                                )}
                                {isSelected && (
                                  <div className="absolute inset-0 border-2 border-vermilion pointer-events-none" />
                                )}
                              </div>

                              {/* Slot Reorder Buttons */}
                              <div className="flex items-center gap-1 pt-1 border-t border-divider/40">
                                <button aria-label={t("Move earlier")}
                                  type="button"
                                  disabled={slotIdx === 0}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMoveShot(slotIdx, 'earlier');
                                  }}
                                  className="cam-icon-button flex-1 py-0.5 rounded-xs bg-paper-dark hover:bg-ink hover:text-white disabled:opacity-30 disabled:pointer-events-none text-ink text-[10px] flex items-center justify-center transition-colors font-bold"
                                  title={t("Move earlier")}
                                >
                                  <ArrowLeft className="w-3 h-3" />
                                </button>
                                <button aria-label={t("Move later")}
                                  type="button"
                                  disabled={slotIdx === totalShotsRequired - 1}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleMoveShot(slotIdx, 'later');
                                  }}
                                  className="cam-icon-button flex-1 py-0.5 rounded-xs bg-paper-dark hover:bg-ink hover:text-white disabled:opacity-30 disabled:pointer-events-none text-ink text-[10px] flex items-center justify-center transition-colors font-bold"
                                  title={t("Move later")}
                                >
                                  <ArrowRight className="w-3 h-3" />
                                </button>
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    </div>

                    {/* Photo Collection Pool (For Model 1 & curation) */}
                    {(rawCapturedShots.length > 0 || capturedShots.length > 0) && (
                      <div className="pt-2 border-t border-divider">
                        <div className="flex items-center justify-between mb-1.5">
                          <label className="editorial-caption text-ink font-bold block">
                            {t("2. Koleksi Foto Terambil")} ({(rawCapturedShots.length || capturedShots.length)} {t("Foto")})
                          </label>
                          <span className="text-[10px] text-vermilion font-medium">
                            {t("Klik foto untuk memasukkan ke")} Slot {selectedSlotIndex + 1}
                          </span>
                        </div>

                        <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-40 overflow-y-auto p-1 bg-paper rounded-xs border border-divider">
                          {(rawCapturedShots.length > 0 ? rawCapturedShots : capturedShots).map((src, pIdx) => {
                            const isAssignedToActiveSlot = shotOrder[selectedSlotIndex] === pIdx;
                            const assignedSlots = shotOrder
                              .map((assignedIdx, sIdx) => (assignedIdx === pIdx ? sIdx + 1 : null))
                              .filter((v): v is number => v !== null);
                            const take = liveTakes[pIdx];
                            const isHovered = previewingLiveIndex === pIdx;

                            return (
                              <button
                                key={pIdx}
                                type="button"
                                onMouseEnter={() => setPreviewingLiveIndex(pIdx)}
                                onMouseLeave={() => setPreviewingLiveIndex(null)}
                                onClick={() => handleAssignShotToSlot(selectedSlotIndex, pIdx)}
                                className={`relative aspect-[4/3] rounded-xs overflow-hidden border transition-all text-left group ${
                                  isAssignedToActiveSlot
                                    ? 'border-vermilion ring-2 ring-vermilion shadow-sm'
                                    : 'border-divider hover:border-ink/50'
                                }`}
                                title={`${t("Masukkan ke Slot")} ${selectedSlotIndex + 1}`}
                              >
                                {isHovered && take?.videoClipUrl ? (
                                  <video
                                    src={take.videoClipUrl}
                                    autoPlay
                                    loop
                                    muted
                                    playsInline
                                    className="w-full h-full object-cover"
                                  />
                                ) : (
                                  <img
                                    src={src}
                                    alt={`Photo ${pIdx + 1}`}
                                    className="w-full h-full object-cover"
                                  />
                                )}
                                <span className="absolute bottom-0.5 right-0.5 px-1 bg-ink/80 text-white text-[8px] font-mono rounded-xs font-bold">
                                  #{pIdx + 1}
                                </span>
                                {take?.videoClipUrl && (
                                  <span className="absolute bottom-0.5 left-0.5 px-1 bg-accent/90 text-white text-[7px] font-mono rounded-xs font-bold">
                                    LIVE
                                  </span>
                                )}
                                {assignedSlots.length > 0 && (
                                  <span className="absolute top-0.5 left-0.5 px-1 bg-vermilion text-white text-[8px] font-mono rounded-xs font-bold">
                                    S{assignedSlots.join(',')}
                                  </span>
                                )}
                              </button>
                            );
                          })}
                        </div>
                      </div>
                    )}

                    {/* Per-Photo Crop & Zoom Controls */}
                    <div className="pt-2 border-t border-divider">
                      <div className="flex items-center justify-between mb-2">
                        <label className="editorial-caption text-ink font-bold block">
                          {t("2. Crop & Zoom for Slot")} {selectedSlotIndex + 1}
                        </label>
                        <button
                          type="button"
                          onClick={() => handleResetCrop(selectedSlotIndex)}
                          className="text-[10px] text-vermilion hover:underline font-bold"
                        >
                          {t("Reset Crop")}
                        </button>
                      </div>

                      <div className="bg-paper p-3 rounded-xs border border-divider space-y-3">
                        {/* Zoom Control */}
                        <div>
                          <div className="flex items-center justify-between text-xs mb-1">
                            <span className="text-ink-muted flex items-center gap-1">
                              <ZoomIn className="w-3.5 h-3.5" />
                              <span>{t("Zoom Scale")}:</span>
                            </span>
                            <span className="font-mono font-bold text-ink">
                              {(cropAdjustments[selectedSlotIndex]?.zoom || 1).toFixed(1)}x
                            </span>
                          </div>
                          <div className="flex items-center gap-2">
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateCrop(selectedSlotIndex, {
                                  zoom: (cropAdjustments[selectedSlotIndex]?.zoom || 1) - 0.2,
                                })
                              }
                              className="w-7 h-7 rounded-xs bg-paper-pure border border-divider hover:border-ink flex items-center justify-center text-xs font-bold text-ink"
                            >
                              -
                            </button>
                            <input
                              type="range"
                              min="1"
                              max="3"
                              step="0.1"
                              value={cropAdjustments[selectedSlotIndex]?.zoom || 1}
                              onChange={(e) =>
                                handleUpdateCrop(selectedSlotIndex, { zoom: parseFloat(e.target.value) })
                              }
                              className="flex-1 accent-vermilion"
                            />
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateCrop(selectedSlotIndex, {
                                  zoom: (cropAdjustments[selectedSlotIndex]?.zoom || 1) + 0.2,
                                })
                              }
                              className="w-7 h-7 rounded-xs bg-paper-pure border border-divider hover:border-ink flex items-center justify-center text-xs font-bold text-ink"
                            >
                              +
                            </button>
                          </div>
                        </div>

                        {/* Pan Offset Controls */}
                        <div>
                          <span className="editorial-caption text-ink-muted text-[10px] block mb-1">
                            {t("Nudge Position (Pan / Offset)")}
                          </span>
                          <div className="grid grid-cols-4 gap-1.5">
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateCrop(selectedSlotIndex, {
                                  offsetX: (cropAdjustments[selectedSlotIndex]?.offsetX || 0) - 0.15,
                                })
                              }
                              className="p-1.5 rounded-xs bg-paper-pure border border-divider hover:border-ink text-xs font-bold text-ink flex items-center justify-center gap-1"
                            >
                              <ArrowLeft className="w-3 h-3" />
                              <span>{t("Left")}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateCrop(selectedSlotIndex, {
                                  offsetX: (cropAdjustments[selectedSlotIndex]?.offsetX || 0) + 0.15,
                                })
                              }
                              className="p-1.5 rounded-xs bg-paper-pure border border-divider hover:border-ink text-xs font-bold text-ink flex items-center justify-center gap-1"
                            >
                              <span>{t("Right")}</span>
                              <ArrowRight className="w-3 h-3" />
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateCrop(selectedSlotIndex, {
                                  offsetY: (cropAdjustments[selectedSlotIndex]?.offsetY || 0) - 0.15,
                                })
                              }
                              className="p-1.5 rounded-xs bg-paper-pure border border-divider hover:border-ink text-xs font-bold text-ink flex items-center justify-center gap-1"
                            >
                              <ArrowUp className="w-3 h-3" />
                              <span>{t("Up")}</span>
                            </button>
                            <button
                              type="button"
                              onClick={() =>
                                handleUpdateCrop(selectedSlotIndex, {
                                  offsetY: (cropAdjustments[selectedSlotIndex]?.offsetY || 0) + 0.15,
                                })
                              }
                              className="p-1.5 rounded-xs bg-paper-pure border border-divider hover:border-ink text-xs font-bold text-ink flex items-center justify-center gap-1"
                            >
                              <ArrowDown className="w-3 h-3" />
                              <span>{t("Down")}</span>
                            </button>
                          </div>
                        </div>

                        {/* Pose Guidance Toggle */}
                        <div className="pt-2 border-t border-divider/60">
                          <label className="flex items-center gap-2 text-xs text-ink cursor-pointer font-medium">
                            <input
                              type="checkbox"
                              checked={showPoseGuidance}
                              onChange={(e) => setShowPoseGuidance(e.target.checked)}
                              className="accent-vermilion"
                            />
                            <span>{t("Show pose guidance prompts during capture")}</span>
                          </label>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* TAB 2: STICKERS & DOODLES */}
                {activeCustomTab === 'stickers' && (
                  <div className="space-y-3.5 animate-in fade-in duration-100">
                    <div className="flex items-center justify-between">
                      <span className="editorial-caption text-ink font-bold">
                        {t("Click any sticker to place it on the strip. Drag to move.")}
                      </span>
                      {stickers.length > 0 && (
                        <button
                          type="button"
                          onClick={handleClearStickers}
                          className="flex items-center gap-1 text-[11px] font-bold text-vermilion hover:text-ink transition-colors"
                        >
                          <Trash2 className="w-3 h-3" />
                          <span>{t("Clear Stickers")}</span>
                        </button>
                      )}
                    </div>

                    {/* Category switcher */}
                    <div className="flex gap-1 border-b border-divider pb-2">
                      {STICKER_PACKS.map((pack) => (
                        <button
                          key={pack.category}
                          type="button"
                          onClick={() => setActiveStickerCategory(pack.category)}
                          className={`px-2.5 py-1 text-xs rounded-xs font-bold transition-colors ${
                            activeStickerCategory === pack.category
                              ? 'bg-ink text-paper'
                              : 'bg-paper text-ink-muted hover:text-ink'
                          }`}
                        >
                          {t(pack.category)}
                        </button>
                      ))}
                    </div>

                    {/* Stickers Grid */}
                    <div className="grid grid-cols-4 sm:grid-cols-6 gap-2 max-h-48 overflow-y-auto pr-1">
                      {STICKER_PACKS.find((p) => p.category === activeStickerCategory)?.stickers.map((s) => (
                        <button
                          key={s.id}
                          type="button"
                          onClick={() => handleAddSticker(s)}
                          className="h-12 flex items-center justify-center bg-paper hover:bg-paper-dark border border-divider hover:border-ink/40 rounded-xs transition-transform hover:scale-105 active:scale-95 shadow-2xs"
                          title={s.label}
                        >
                          {s.type === 'emoji' ? (
                            <span className="text-2xl">{s.content}</span>
                          ) : (
                            <span
                              style={{ backgroundColor: s.color || '#E64B32' }}
                              className="px-1.5 py-0.5 rounded-xs text-white text-[9px] font-black uppercase tracking-wider"
                            >
                              {s.content}
                            </span>
                          )}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* TAB 3: FILTERS & COLOR GRADING */}
                {activeCustomTab === 'filter' && (
                  <div className="space-y-4 animate-in fade-in duration-100">
                    <label className="editorial-caption text-ink font-bold block mb-1">
                      {t("Live Tone Grading")}
                    </label>
                    <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
                      {FILTERS.map((f) => (
                        <button
                          key={f.id}
                          type="button"
                          onClick={() => {
                            setFilter(f.id);
                            reRenderWith(frameColor, f.id, stickers, stripTitle, showDateStamp);
                          }}
                          className={`p-2.5 rounded-xs text-left border transition-all ${
                            filter === f.id
                              ? 'bg-paper border-ink text-ink font-bold ring-1 ring-ink'
                              : 'bg-paper-pure border-divider text-ink-muted hover:text-ink'
                          }`}
                        >
                          <span className="block text-xs font-bold text-ink">{t(f.label)}</span>
                          <span className="block text-[10px] text-ink-muted truncate mt-0.5">
                            {t(f.desc)}
                          </span>
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {/* TAB 4: CUSTOM TITLE & DATE */}
                {activeCustomTab === 'text' && (
                  <div className="space-y-3.5 animate-in fade-in duration-100">
                    <div>
                      <label htmlFor="strip-title-input" className="editorial-caption text-ink font-bold block mb-1">
                        {t("Custom Tagline / Title")}
                      </label>
                      <input
                        id="strip-title-input"
                        type="text"
                        maxLength={60}
                        value={stripTitle}
                        onChange={(e) => {
                          setStripTitle(e.target.value);
                          reRenderWith(frameColor, filter, stickers, e.target.value, showDateStamp);
                        }}
                        placeholder="CAM. • Capture at moment"
                        className="w-full px-3 py-2 bg-paper border border-divider rounded-xs text-xs text-ink placeholder-ink-faint focus:outline-none focus:border-ink transition-colors font-medium"
                      />
                    </div>

                    <div className="pt-2">
                      <label className="flex items-center gap-2 text-xs text-ink cursor-pointer font-medium">
                        <input
                          type="checkbox"
                          checked={showDateStamp}
                          onChange={(e) => {
                            setShowDateStamp(e.target.checked);
                            reRenderWith(frameColor, filter, stickers, stripTitle, e.target.checked);
                          }}
                          className="accent-vermilion"
                        />
                        <span>{t("Display date stamp and attendee badge")}</span>
                      </label>
                    </div>
                  </div>
                )}
              </div>

              {/* CAM-P2-07: Distinct Optional Face Enrollment */}
              <div className="mt-4 p-3.5 rounded-xs bg-paper border border-divider text-xs">
                <div className="flex items-start gap-2.5">
                  <ShieldCheck className="w-4 h-4 text-ink-muted shrink-0 mt-0.5" />
                  <div className="flex-1">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-ink">
                        {t("Smart Face Search (Optional)")}
                      </span>
                      {faceLinked && (
                        <span className="inline-flex items-center gap-1 text-[10px] font-bold text-emerald-700 bg-emerald-50 px-2 py-0.5 rounded-full border border-emerald-200">
                          <Check className="w-3 h-3" />
                          {t("Face Linked")}
                        </span>
                      )}
                    </div>
                    <p className="text-[11px] text-ink-muted mt-1 leading-relaxed">
                      {t(
                        "Your photo strip is rendered entirely on your device. Linking your face to find event gallery photos is a separate, optional choice that you can revoke at any time."
                      )}
                    </p>

                    {faceLinkError && (
                      <p className="mt-2 text-[11px] text-red-600 bg-red-50 p-2 rounded-xs border border-red-200">
                        {faceLinkError}
                      </p>
                    )}

                    {!faceLinked && user && (
                      <button
                        type="button"
                        onClick={handleOptInFaceEnrollment}
                        disabled={isLinkingFace}
                        className="mt-3 inline-flex items-center gap-1.5 px-3 py-1.5 bg-paper-pure hover:bg-paper-dark border border-ink text-ink text-[11px] font-bold rounded-xs transition-colors shadow-2xs"
                      >
                        <Sparkles className="w-3.5 h-3.5 text-vermilion" />
                        <span>
                          {isLinkingFace
                            ? t("Linking Face…")
                            : t("Opt-in & Link Face to Gallery")}
                        </span>
                      </button>
                    )}

                    {!faceLinked && !user && (
                      <p className="mt-2 text-[10px] text-ink-faint italic">
                        {t("Sign in to your account if you would like to optionally link your face to event galleries.")}
                      </p>
                    )}
                  </div>
                </div>
              </div>

              {/* Bottom Action Buttons */}
              <div className="mt-6 pt-4 border-t border-divider flex flex-col gap-2.5">
                <button
                  type="button"
                  onClick={handleDownloadStrip}
                  disabled={renderingStrip || !finalStripUrl}
                  className="btn-ghost w-full justify-center text-xs uppercase tracking-wider font-bold py-2.5"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>{t("Download Strip (PNG)")}</span>
                </button>

                {/* Animated GIF and Live Video Export Buttons */}
                {liveTakes.length > 0 && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      onClick={handleDownloadAnimatedGif}
                      disabled={exportingLive !== null}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-paper hover:bg-paper-dark border border-divider hover:border-ink/50 text-ink rounded-xs text-xs font-bold transition-colors disabled:opacity-50"
                      title={t("Unduh strip animasi dalam format GIF")}
                    >
                      <Film className="w-3.5 h-3.5 text-accent" />
                      <span>{exportingLive === 'gif' ? t("Memproses GIF…") : t("Unduh Animasi (GIF)")}</span>
                    </button>

                    <button
                      type="button"
                      onClick={handleDownloadAnimatedWebm}
                      disabled={exportingLive !== null}
                      className="inline-flex items-center justify-center gap-1.5 px-3 py-2 bg-paper hover:bg-paper-dark border border-divider hover:border-ink/50 text-ink rounded-xs text-xs font-bold transition-colors disabled:opacity-50"
                      title={t("Unduh klip live video WebM/MP4")}
                    >
                      <Video className="w-3.5 h-3.5 text-vermilion" />
                      <span>{exportingLive === 'webm' ? t("Memproses Video…") : t("Unduh Live Clip")}</span>
                    </button>
                  </div>
                )}

                <button
                  type="button"
                  onClick={handleFinalizeAndShowQr}
                  disabled={finalizingSession}
                  className="btn-vermilion w-full justify-center text-xs uppercase tracking-wider font-bold py-3 shadow-sm disabled:opacity-50"
                >
                  <QrCode className="w-4 h-4" />
                  <span>
                    {finalizingSession
                      ? t("Menyimpan foto & membuat QR…")
                      : t("Selesai & Buat Kode QR")}
                  </span>
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setStep('configure');
                    setSessionSecondsLeft(mode === 'MODEL_1' ? 60 : 180);
                    startCamera();
                    setCapturedShots([]);
                    setRawCapturedShots([]);
                    setPendingShot(null);
                    setPendingRawShot(null);
                    setStickers([]);
                    setCurrentShotIndex(0);
                  }}
                  className="mt-2 editorial-caption text-ink-muted hover:text-ink flex items-center justify-center gap-1 mx-auto transition-colors font-bold text-xs"
                >
                  <RefreshCw className="w-3 h-3" />
                  <span>{t("Retake Photo Strip")}</span>
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Step 5: DEDICATED QR CODE & SESSION DOWNLOAD SCREEN */}
        {step === 'complete' && qrClaimResult && (
          <div className="mt-4 flex flex-col items-center py-2 max-w-2xl mx-auto w-full animate-in fade-in duration-200">
            {/* Header */}
            <div className="text-center mb-4">
              <div className="w-12 h-12 rounded-full bg-emerald-100 text-emerald-600 flex items-center justify-center mx-auto mb-2 shadow-sm border border-emerald-200">
                <CheckCircle2 className="w-6 h-6" />
              </div>
              <h3 className="text-xl sm:text-2xl font-black text-ink tracking-tight uppercase">
                {t("Foto Berhasil Dibuat!")} 📸
              </h3>
              <p className="text-xs text-ink-muted mt-1 max-w-md mx-auto leading-relaxed">
                {t("Buka kamera HP Anda dan arahkan ke kode QR di bawah. Masukkan data diri singkat untuk mengunduh semua hasil foto & video live.")}
              </p>
            </div>

            {/* QR Card & Preview Card Side by Side */}
            <div className="w-full bg-paper-pure rounded-md border border-divider p-5 shadow-photo-lift grid grid-cols-1 sm:grid-cols-12 gap-5 items-center">
              {/* QR Code Column */}
              <div className="sm:col-span-7 flex flex-col items-center text-center">
                <div className="relative p-3 bg-white rounded-md border-2 border-ink shadow-photo flex items-center justify-center">
                  <LocalQRCode
                    value={
                      qrClaimResult.claimUrl.startsWith('http://') || qrClaimResult.claimUrl.startsWith('https://')
                        ? qrClaimResult.claimUrl
                        : `${(
                            process.env.NEXT_PUBLIC_CLIENT_VAULT_URL ||
                            process.env.NEXT_PUBLIC_CLAIM_BASE_URL ||
                            (typeof window !== 'undefined' ? window.location.origin : '')
                          ).replace(/\/+$/, '')}${qrClaimResult.claimUrl}`
                    }
                    size={220}
                  />
                  <div className="absolute -bottom-2.5 px-3 py-0.5 rounded-full bg-ink text-white font-mono text-[9px] font-bold uppercase tracking-wider shadow-sm">
                    SCAN DENGAN HP
                  </div>
                </div>

                {/* Direct Link & Copy Button */}
                <div className="mt-5 w-full flex items-center gap-1.5">
                  <input
                    type="text"
                    readOnly
                    value={
                      qrClaimResult.claimUrl.startsWith('http://') || qrClaimResult.claimUrl.startsWith('https://')
                        ? qrClaimResult.claimUrl
                        : `${(
                            process.env.NEXT_PUBLIC_CLIENT_VAULT_URL ||
                            process.env.NEXT_PUBLIC_CLAIM_BASE_URL ||
                            (typeof window !== 'undefined' ? window.location.origin : '')
                          ).replace(/\/+$/, '')}${qrClaimResult.claimUrl}`
                    }
                    className="flex-1 px-2.5 py-1.5 bg-paper border border-divider rounded-xs text-[11px] font-mono text-ink truncate select-all"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      const url =
                        qrClaimResult.claimUrl.startsWith('http://') || qrClaimResult.claimUrl.startsWith('https://')
                          ? qrClaimResult.claimUrl
                          : `${(
                              process.env.NEXT_PUBLIC_CLIENT_VAULT_URL ||
                              process.env.NEXT_PUBLIC_CLAIM_BASE_URL ||
                              (typeof window !== 'undefined' ? window.location.origin : '')
                            ).replace(/\/+$/, '')}${qrClaimResult.claimUrl}`;
                      navigator.clipboard.writeText(url);
                      setCopiedLink(true);
                      setTimeout(() => setCopiedLink(false), 3000);
                    }}
                    className="px-3 py-1.5 rounded-xs bg-paper-dark hover:bg-ink hover:text-white border border-divider text-ink text-xs font-bold transition-colors flex items-center gap-1 shrink-0"
                    title={t("Salin Tautan")}
                  >
                    {copiedLink ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5" />}
                    <span>{copiedLink ? t("Tersalin!") : t("Salin")}</span>
                  </button>
                </div>
              </div>

              {/* Strip Preview & Summary Column */}
              <div className="sm:col-span-5 flex flex-col items-center justify-between h-full border-t sm:border-t-0 sm:border-l border-divider pt-4 sm:pt-0 sm:pl-5">
                <div className="w-full text-left">
                  <span className="editorial-caption text-vermilion font-bold block mb-1">
                    RINGKASAN SESI
                  </span>
                  <p className="text-xs font-mono font-bold text-ink truncate">
                    ID: {qrClaimResult.sessionId}
                  </p>
                  <p className="text-[11px] text-ink-muted mt-0.5">
                    Format: <span className="font-semibold text-ink">{frameType}</span> · Gaya: <span className="font-semibold text-ink">{designStyle}</span>
                  </p>
                </div>

                {finalStripUrl && (
                  <div className="my-2.5 max-h-44 rounded-xs overflow-hidden border border-divider shadow-sm bg-ink/5">
                    <img
                      src={finalStripUrl}
                      alt="Strip Preview"
                      className="max-h-44 w-auto object-contain"
                    />
                  </div>
                )}

                <div className="w-full text-left bg-paper p-2.5 rounded-xs border border-divider text-[10px] text-ink-muted leading-relaxed">
                  <p className="font-bold text-ink text-[11px] mb-1">
                    Isi Berkas Sesi:
                  </p>
                  <ul className="space-y-0.5 list-disc list-inside">
                    <li>1x Strip Foto Frame (PNG)</li>
                    {liveTakes.length > 0 && <li>1x Strip Animasi (GIF)</li>}
                    <li>{rawCapturedShots.length || totalShotsRequired}x Foto Raw Asli</li>
                    {liveTakes.length > 0 && <li>{liveTakes.length}x Video Live Klip</li>}
                  </ul>
                </div>
              </div>
            </div>

            {/* Print status toast message */}
            {printSuccessMsg && (
              <div className="mt-3 p-3 rounded-xs bg-indigo-50 border border-indigo-200 text-xs font-semibold text-indigo-900 flex items-center gap-2 animate-in fade-in">
                <Printer className="w-4 h-4 text-indigo-600 shrink-0" />
                <span>{printSuccessMsg}</span>
              </div>
            )}

            {/* Bottom Actions & Auto-Reset Timer */}
            <div className="mt-5 w-full flex flex-col sm:flex-row items-center justify-between gap-3 bg-paper-pure p-3.5 rounded-md border border-divider">
              <div className="flex items-center gap-2 text-xs font-mono font-bold text-ink">
                <Clock className="w-4 h-4 text-vermilion animate-pulse" />
                <span>{t("Auto-reset sesi dalam")}:</span>
                <span className="text-vermilion font-black text-sm">{autoResetSeconds}s</span>
              </div>

              <div className="flex flex-wrap items-center gap-2 w-full sm:w-auto">
                <button
                  type="button"
                  onClick={() => {
                    if (!finalStripUrl) return;
                    printImageViaBrowser(finalStripUrl, frameType, stripTitle || 'PowerPlay 3.0');
                  }}
                  className="px-4 py-2.5 rounded-xs bg-white hover:bg-paper-dark border border-divider text-ink text-xs font-bold transition-all flex items-center justify-center gap-1.5 w-full sm:w-auto shrink-0 shadow-xs"
                  title={t("Cetak langsung ke printer biasa (A5 / desktop)")}
                >
                  <Printer className="w-4 h-4 text-vermilion" />
                  <span>{frameType === 'a5-collage' ? t("Cetak A5 (Printer Biasa)") : t("Cetak Browser")}</span>
                </button>

                <button
                  type="button"
                  onClick={handleSilentPrint}
                  disabled={isPrinting}
                  className="px-4 py-2.5 rounded-xs bg-paper-dark hover:bg-ink hover:text-white border border-divider text-ink text-xs font-bold transition-all flex items-center justify-center gap-1.5 w-full sm:w-auto shrink-0 shadow-xs"
                  title={t("Kirim ke printer bridge / thermal")}
                >
                  <Printer className="w-4 h-4 text-accent" />
                  <span>{isPrinting ? t("Mencetak...") : t("Cetak Fisik")}</span>
                </button>

                <button
                  type="button"
                  onClick={handleConfirmCancel}
                  className="btn-vermilion w-full sm:w-auto px-6 py-2.5 justify-center text-xs uppercase tracking-wider font-bold shadow-sm"
                >
                  <span>{t("Pengunjung Berikutnya / Selesai")}</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        )}
      </div>

      <BoothCancelDialog
        isOpen={showCancelDialog}
        onKeepShooting={() => setShowCancelDialog(false)}
        onConfirmCancel={handleConfirmCancel}
      />
    </div>
  );
}
