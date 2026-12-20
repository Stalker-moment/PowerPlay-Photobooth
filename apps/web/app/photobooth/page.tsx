'use client';
import './studio.css';
import './terminal.css';

import React, { useState, useRef, useEffect, useCallback } from 'react';
import Link from 'next/link';
import { useLanguage } from '../../components/LanguageProvider';
import LanguageSwitcher from '../../components/LanguageSwitcher';
import PowerPlayBrandLogo from '../../components/PowerPlayBrandLogo';
import StudioLoader, { ApertureMark, ButtonLoader } from '../../components/StudioLoader';
import { useRouter } from 'next/navigation';
import {
  Camera, Clock, ArrowRight, ArrowLeft, ShieldCheck, Check,
  Palette, Sliders, Type, RotateCw, Play, QrCode, Copy, Printer,
  Settings, Lock, RefreshCw, AlertCircle, X, Layers, Film, Sparkles,
  Volume2, VolumeX, Maximize, Minimize, ZoomIn, CreditCard, CheckCircle2, ExternalLink
} from 'lucide-react';
import confetti from 'canvas-confetti';
import QRCode from 'qrcode';
import { boothSound } from '../../lib/photobooth/soundEffects';
import {
  BRIDGE_DSLR_CAMERA_ID,
  BrowserVideoDevice,
  CAMERA_CHANGED_EVENT,
  buildFlexibleVideoConstraints,
  getSavedCameraDeviceId,
  listBrowserVideoDevices,
  pickPreferredBrowserCamera,
  saveCameraDeviceId,
} from '../../lib/photobooth/cameraSelector';

import {
  startBoothSession,
  getStoredPaymentTicket,
  reserveBoothClaim,
  finalizeBoothSession,
  getBoothSettings,
  getPaymentConfig,
  recordPrintJob,
  operatorBypassPayment,
  BoothSettingsData,
  BoothFinalizeResponse,
  createPaymentOrder,
  checkPaymentStatus,
  CreatePaymentOrderResponse,
  PaymentConfigResponse
} from '../../lib/api';
import {
  decrementPaperCount,
  getPaperTrackerState,
  subscribePaperTracker,
} from '../../lib/photobooth/paperTracker';

declare global {
  interface Window {
    snap?: {
      pay: (
        token: string,
        callbacks?: {
          onSuccess?: () => void;
          onPending?: () => void;
          onError?: () => void;
          onClose?: () => void;
        },
      ) => void;
    };
  }
}
import {
  enqueueUploadJob,
  getQueueStatus,
  subscribeQueueStatus,
  startQueueWorker,
  retryUploadJob,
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
  isA5Layout,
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
import { printImageViaBrowser } from '../../lib/photobooth/printA5';
import {
  recordLivePhotoTake,
  startCountdownLiveRecording,
  cleanupLivePhotoTakes,
  createLiveTakeFromStill,
  createFilteredVideoFromFrames,
  blobToDataUrl,
  LivePhotoTake,
  CountdownLiveRecorderHandle,
} from '../../lib/photobooth/livePhotoRecorder';
import {
  renderAnimatedStripGif,
  renderAnimatedStripVideo,
  createAnimatedStripPlayer,
  AnimatedFrameSlot,
} from '../../lib/photobooth/animatedFrameRenderer';
import BoothTerminalGuard from '../../components/BoothTerminalGuard';
import BoothStylePreview from '../../components/BoothStylePreview';
import BoothFramePicker from '../../components/BoothFramePicker';
import { CaptureCoordinator } from '../../lib/photobooth/captureCoordinator';
import BoothPrintPreview from '../../components/BoothPrintPreview';
import LocalQRCode from '../../components/LocalQRCode';
import AdminBoothDrawer from '../../components/AdminBoothDrawer';
import BoothCancelDialog from '../../components/BoothCancelDialog';
import { useConfirmation } from '../../components/ConfirmationDialog';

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
  const { alert: showAlert, prompt: showPrompt } = useConfirmation();

  const isClientOnlyMode = process.env.NEXT_PUBLIC_STANDALONE_CLIENT === 'true';
  if (isClientOnlyMode) {
    return (
      <div className="min-h-screen bg-[#FAF7F0] flex flex-col items-center justify-center p-6 text-center text-[#1E2D4D]">
        <div className="max-w-md w-full bg-white rounded-3xl border border-[#2B2B2B]/10 p-8 shadow-[0_14px_34px_-20px_rgba(24,34,52,0.14)]">
          <div className="w-16 h-16 rounded-2xl bg-[#FFD100] border border-[#2B2B2B]/12 text-[#1E2D4D] flex items-center justify-center mx-auto mb-4 shadow-xs text-2xl font-black">
            📸
          </div>
          <span className="inline-block px-3 py-1 rounded-full text-[10px] font-mono font-black bg-[#425D9A] text-white uppercase tracking-wider mb-2">
            STAND PHOTOBOOTH OFFLINE
          </span>
          <h2 className="text-lg font-black text-[#1E2D4D] tracking-tight">
            Terminal Bilik Foto Beroperasi di Stand Fisik
          </h2>
          <p className="text-xs font-bold text-[#1E2D4D]/70 mt-2 leading-relaxed">
            Halaman ini khusus untuk layar interaktif stand bilik foto. Untuk melihat hasil foto acara dan klaim photobooth, silakan kunjungi Galeri Acara atau pindai kode QR dari cetakan foto Anda.
          </p>
          <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
            <Link
              href="/"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-[#2B2B2B]/12 bg-[#FFD100] hover:bg-[#F2C600] text-[#1E2D4D] text-xs font-black uppercase tracking-wider shadow-2xs transition-all"
            >
              Ke Beranda
            </Link>
            <Link
              href="/events"
              className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border border-[#2B2B2B]/12 bg-[#425D9A] hover:bg-[#354C82] text-white text-xs font-black uppercase tracking-wider shadow-2xs transition-all"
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
    livePhotoDuration: 5,
    defaultLayout: 'a5-collage',
    defaultStyle: 'powerplay-a5-sunburst',
    cameraAdapter: 'opencv',
    printerName: null,
    printerCopies: 1,
    silentPrintEnabled: true,
  });

  const liveDurationSec = Math.max(2, Math.min(10, Number(boothSettings.livePhotoDuration) || 5));
  const liveDurationSecRef = useRef(liveDurationSec);
  liveDurationSecRef.current = liveDurationSec;
  const activeLiveRecorderRef = useRef<CountdownLiveRecorderHandle | null>(null);
  const abortActiveLiveRecorder = () => {
    if (activeLiveRecorderRef.current) {
      activeLiveRecorderRef.current.abort();
      activeLiveRecorderRef.current = null;
    }
  };

  const [isAdminDrawerOpen, setIsAdminDrawerOpen] = useState(false);
  const designPreviewRef = useRef(false);
  const stripRenderRequestRef = useRef(0);

  // Flow Steps: 'idle' | 'payment' | 'guidance' | 'capturing' | 'review' | 'styling' | 'complete'
  const captureCoordinator = useRef(new CaptureCoordinator());
  const pendingLiveRef = useRef<LivePhotoTake | null>(null);
  const finishingCaptureRef = useRef(false);
  const finalizingRef = useRef(false);
  const startingRef = useRef(false);
  const paymentAdvanceRef = useRef(false);
  const [terminalPanelOpen, setTerminalPanelOpen] = useState(false);
  const [flowNotice, setFlowNotice] = useState('');
  const [step, setStep] = useState<'idle' | 'payment' | 'guidance' | 'capturing' | 'review' | 'styling' | 'complete'>('idle');
  const stepRef = useRef(step); stepRef.current = step;
  const panelOpenRef = useRef(false); panelOpenRef.current = terminalPanelOpen;

  // Payment Gateway State
  const [paymentConfig, setPaymentConfig] = useState<PaymentConfigResponse | null>(null);
  const [paymentOrder, setPaymentOrder] = useState<CreatePaymentOrderResponse | null>(null);
  const [paymentQrDataUrl, setPaymentQrDataUrl] = useState<string | null>(null);
  const [paymentStatus, setPaymentStatus] = useState<'IDLE' | 'PENDING' | 'PAID' | 'EXPIRED' | 'ERROR'>('IDLE');
  const [paymentTimeLeft, setPaymentTimeLeft] = useState<number>(300);
  const [paymentStage, setPaymentStage] = useState<'CONFIRMATION' | 'QRIS'>('CONFIRMATION');
  const [isGeneratingPayment, setIsGeneratingPayment] = useState<boolean>(false);
  const [paymentError, setPaymentError] = useState<string | null>(null);
  const [snapReady, setSnapReady] = useState<boolean>(false);
  const [copiedQrUrl, setCopiedQrUrl] = useState<boolean>(false);
  const [qrImgError, setQrImgError] = useState<boolean>(false);

  // Camera & Media Streams
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const [cameraActive, setCameraActive] = useState(false);
  const [cameraReady, setCameraReady] = useState(false);
  const cameraOpeningRef = useRef(false);
  const cameraEpochRef = useRef(0);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [availableCameras, setAvailableCameras] = useState<BrowserVideoDevice[]>([]);
  const [selectedCameraId, setSelectedCameraId] = useState<string>('');
  const selectedCameraIdRef = useRef<string>('');
  const cameraAdapterRef = useRef<string>('opencv');
  const [bridgeCameraStatus, setBridgeCameraStatus] = useState<{
    connected?: boolean;
    model?: string;
    adapter?: string;
    usb_detected?: boolean;
    usb_mode?: string;
    is_standby_splash?: boolean;
    live_view_active?: boolean;
    supports_hardware_shutter?: boolean;
    webserver_online?: boolean;
    hint?: string;
  } | null>(null);
  const bridgeHardwareShutterRef = useRef<boolean>(false);
  const bridgeLiveViewActiveRef = useRef<boolean>(false);
  const bridgeWsRef = useRef<WebSocket | null>(null);
  const bridgeStreamActiveRef = useRef<boolean>(false);
  const [usingBridgeDslr, setUsingBridgeDslr] = useState(false);
  const [refreshingCamera, setRefreshingCamera] = useState(false);
  const closeBridgeLiveView = useCallback(() => {
    bridgeStreamActiveRef.current = false;
    setUsingBridgeDslr(false);
    if (bridgeWsRef.current) {
      try { bridgeWsRef.current.close(); } catch { /* ignore */ }
      bridgeWsRef.current = null;
    }
  }, []);
  const [mirrorPreview, setMirrorPreview] = useState(true);
  const mirrorPreviewRef = useRef(true);
  useEffect(() => {
    mirrorPreviewRef.current = mirrorPreview;
  }, [mirrorPreview]);

  // Idle / Attract-Screen Live Camera Eye-Catcher ("Live Mirror")
  const [idleLivePreviewEnabled, setIdleLivePreviewEnabled] = useState(true);
  const [idlePreviewMode, setIdlePreviewMode] = useState<'sample' | 'bridge' | 'webcam'>('sample');
  const [idlePreviewLabel, setIdlePreviewLabel] = useState<string>('');
  const [idleCameraNeedsClick, setIdleCameraNeedsClick] = useState(false);
  const [idleLiveRetryNonce, setIdleLiveRetryNonce] = useState(0);
  const [isPageVisible, setIsPageVisible] = useState(true);
  const idleCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const idleVideoRef = useRef<HTMLVideoElement | null>(null);
  const idleWsRef = useRef<WebSocket | null>(null);
  const idleStreamRef = useRef<MediaStream | null>(null);
  const idleManualWebcamTriggerRef = useRef(false);

  const stopIdlePreviewImmediate = useCallback(() => {
    if (idleWsRef.current) {
      const ws = idleWsRef.current;
      idleWsRef.current = null;
      try {
        ws.onopen = null;
        ws.onmessage = null;
        ws.onerror = null;
        ws.onclose = null;
        ws.close();
      } catch { /* ignore */ }
    }
    if (idleStreamRef.current) {
      idleStreamRef.current.getTracks().forEach((track) => {
        try { track.stop(); } catch { /* ignore */ }
      });
      idleStreamRef.current = null;
    }
    if (idleVideoRef.current) {
      try { idleVideoRef.current.srcObject = null; } catch { /* ignore */ }
    }
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    try {
      const savedPref = window.localStorage.getItem('pp_booth_idle_live_preview');
      if (savedPref === '0') setIdleLivePreviewEnabled(false);
    } catch { /* ignore */ }
    const syncVisibility = () => setIsPageVisible(document.visibilityState === 'visible');
    syncVisibility();
    document.addEventListener('visibilitychange', syncVisibility);
    return () => document.removeEventListener('visibilitychange', syncVisibility);
  }, []);

  const toggleIdleLivePreview = useCallback(() => {
    setIdleLivePreviewEnabled((prev) => {
      const next = !prev;
      try { window.localStorage.setItem('pp_booth_idle_live_preview', next ? '1' : '0'); } catch { /* ignore */ }
      if (!next) {
        stopIdlePreviewImmediate();
        setIdlePreviewMode('sample');
      } else {
        setIdleLiveRetryNonce((n) => n + 1);
      }
      return next;
    });
  }, [stopIdlePreviewImmediate]);

  const enableIdleWebcamOnClick = useCallback(() => {
    idleManualWebcamTriggerRef.current = true;
    setIdleCameraNeedsClick(false);
    setIdleLivePreviewEnabled(true);
    try { window.localStorage.setItem('pp_booth_idle_live_preview', '1'); } catch { /* ignore */ }
    setIdleLiveRetryNonce((n) => n + 1);
  }, []);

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

  // Customization — Locked exclusively to A5 (148×210 mm) layouts & PowerPlay A5 print-ready frames
  const [layoutId, setLayoutId] = useState<BoothLayout>('a5-collage');
  const [styleId, setStyleId] = useState<BoothStyleId>('powerplay-a5-sunburst');

  // Tablet / iPad Mirror UI Scale (100% / 110% / 120%) — starts at 100% for zero-scroll fit
  const [uiScale, setUiScale] = useState<number>(1);
  const [editorTab, setEditorTab] = useState<'frame' | 'layout' | 'filter' | 'caption'>('frame');
  const [queueStatus, setQueueStatus] = useState<BoothUploadQueueStatus>({
    total: 0,
    pending: 0,
    uploading: 0,
    completed: 0,
    failed: 0,
    jobs: [],
  });
  useEffect(() => {
    const unsubscribe = subscribeQueueStatus(setQueueStatus);
    startQueueWorker();
    return unsubscribe;
  }, []);
  useEffect(() => {
    try {
      const saved = Number(window.localStorage.getItem('pp_booth_ui_scale'));
      if (saved === 1 || saved === 1.1 || saved === 1.2) {
        setUiScale(saved);
      }
    } catch {}
  }, []);
  const cycleUiScale = () => {
    const next = uiScale === 1 ? 1.1 : uiScale === 1.1 ? 1.2 : 1;
    setUiScale(next);
    try { window.localStorage.setItem('pp_booth_ui_scale', String(next)); } catch {}
  };

  const allowedBoothLayouts = React.useMemo(() => {
    const a5Layouts = BOOTH_LAYOUTS.filter((l) => isA5Layout(l.id));
    const list = boothSettings.allowedLayouts;
    if (!list || list.length === 0) return a5Layouts;
    const set = new Set(list);
    const filtered = a5Layouts.filter((l) => set.has(l.id));
    return filtered.length > 0 ? filtered : a5Layouts;
  }, [boothSettings.allowedLayouts]);

  const allowedBoothStyles = React.useMemo(() => {
    const list = boothSettings.allowedStyles;
    if (!list || list.length === 0) return BOOTH_STYLES;
    const set = new Set(list);
    const filtered = BOOTH_STYLES.filter((s) => set.has(s.id));
    return filtered.length > 0 ? filtered : BOOTH_STYLES;
  }, [boothSettings.allowedStyles]);

  useEffect(() => {
    if (!allowedBoothLayouts.some((l) => l.id === layoutId)) {
      const nextLayout = allowedBoothLayouts.some((l) => l.id === boothSettings.defaultLayout)
        ? (boothSettings.defaultLayout as BoothLayout)
        : allowedBoothLayouts[0].id;
      setLayoutId(nextLayout);
    }
  }, [allowedBoothLayouts, boothSettings.defaultLayout, layoutId]);

  useEffect(() => {
    if (!allowedBoothStyles.some((s) => s.id === styleId)) {
      const nextStyle = allowedBoothStyles.some((s) => s.id === boothSettings.defaultStyle)
        ? (boothSettings.defaultStyle as BoothStyleId)
        : allowedBoothStyles[0].id;
      setStyleId(nextStyle);
    }
  }, [allowedBoothStyles, boothSettings.defaultStyle, styleId]);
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
  const printingRef = useRef(false);
  const [printToast, setPrintToast] = useState<string | null>(null);

  // Cancel Dialog & Field Reliability State
  const [showCancelDialog, setShowCancelDialog] = useState(false);
  const [showBypassModal, setShowBypassModal] = useState(false);
  const [bypassMethod, setBypassMethod] = useState<'CASH' | 'VOUCHER'>('CASH');
  const [bypassPin, setBypassPin] = useState('');
  const [bypassNote, setBypassNote] = useState('');
  const [bypassBusy, setBypassBusy] = useState(false);
  const [bypassError, setBypassError] = useState<string | null>(null);
  const [inactivityWarningSecs, setInactivityWarningSecs] = useState<number | null>(null);
  const lastActivityRef = useRef<number>(Date.now());
  const [isNetworkOnline, setIsNetworkOnline] = useState(true);
  const [bridgeOnline, setBridgeOnline] = useState<boolean | null>(null);
  const [paperRemaining, setPaperRemaining] = useState<number>(100);
  panelOpenRef.current = terminalPanelOpen || showCancelDialog || isAdminDrawerOpen || showBypassModal;
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [showZoomQr, setShowZoomQr] = useState(false);

  // Keep SuperDisplay / Tablet / Laptop screen awake during booth operation
  useEffect(() => {
    if (typeof window === 'undefined' || typeof navigator === 'undefined') return;
    let wakeLockSentinel: any = null;
    let disposed = false;

    const acquireWakeLock = async () => {
      try {
        const wl = (navigator as any).wakeLock;
        if (!wl || disposed || document.visibilityState !== 'visible') return;
        wakeLockSentinel = await wl.request('screen');
      } catch {
        // Ignore on unsupported browsers or battery-saver restrictions
      }
    };

    const handleVisibility = () => {
      if (document.visibilityState === 'visible') {
        void acquireWakeLock();
      }
    };

    void acquireWakeLock();
    document.addEventListener('visibilitychange', handleVisibility);
    return () => {
      disposed = true;
      document.removeEventListener('visibilitychange', handleVisibility);
      wakeLockSentinel?.release?.().catch(() => {});
    };
  }, []);

  // Track online/offline status & live paper counter across tabs (Booth <-> Laptop Portal)
  useEffect(() => {
    if (typeof window === 'undefined') return;
    setIsNetworkOnline(navigator.onLine);
    setPaperRemaining(getPaperTrackerState().remaining);
    const onOnline = () => setIsNetworkOnline(true);
    const onOffline = () => setIsNetworkOnline(false);
    window.addEventListener('online', onOnline);
    window.addEventListener('offline', onOffline);
    const unsubPaper = subscribePaperTracker((st) => setPaperRemaining(st.remaining));
    return () => {
      window.removeEventListener('online', onOnline);
      window.removeEventListener('offline', onOffline);
      unsubPaper();
    };
  }, []);

  // Silent periodic Hardware Bridge check while idle/preparing so operators spot disconnects early
  useEffect(() => {
    if (typeof window === 'undefined' || designPreviewRef.current) return;
    if (step !== 'idle' && step !== 'guidance') return;
    let active = true;
    const probe = async () => {
      const controller = new AbortController();
      const timeoutId = window.setTimeout(() => controller.abort(), 1600);
      try {
        const res = await fetch('http://127.0.0.1:8765/api/camera/status', { signal: controller.signal });
        if (!active) return;
        if (res.ok) {
          const data = await res.json();
          setBridgeOnline(true);
          setBridgeCameraStatus(data);
          const usingExplicitBrowserCam =
            Boolean(selectedCameraIdRef.current) &&
            selectedCameraIdRef.current !== BRIDGE_DSLR_CAMERA_ID &&
            !bridgeStreamActiveRef.current;
          bridgeHardwareShutterRef.current = Boolean(
            data?.connected &&
            data?.supports_hardware_shutter &&
            (!usingExplicitBrowserCam || !data?.live_view_active)
          );
          bridgeLiveViewActiveRef.current = Boolean(data?.connected && data?.live_view_active);
        } else {
          setBridgeOnline(false);
          bridgeHardwareShutterRef.current = false;
          bridgeLiveViewActiveRef.current = false;
        }
      } catch {
        if (active) {
          setBridgeOnline(false);
          bridgeHardwareShutterRef.current = false;
          bridgeLiveViewActiveRef.current = false;
        }
      } finally {
        window.clearTimeout(timeoutId);
      }
    };
    void probe();
    const interval = window.setInterval(() => { void probe(); }, 18000);
    return () => {
      active = false;
      window.clearInterval(interval);
    };
  }, [step]);

  // Global Inactivity Watchdog for 'guidance' and payment 'CONFIRMATION' steps (90s idle -> 15s warning -> reset)
  useEffect(() => {
    const watched =
      !designPreviewRef.current &&
      (step === 'guidance' || (step === 'payment' && paymentStage === 'CONFIRMATION' && paymentStatus !== 'PAID'));
    if (!watched) {
      setInactivityWarningSecs(null);
      return;
    }

    lastActivityRef.current = Date.now();
    setInactivityWarningSecs(null);

    const bumpActivity = () => {
      lastActivityRef.current = Date.now();
      setInactivityWarningSecs(null);
    };

    window.addEventListener('pointerdown', bumpActivity, { passive: true });
    window.addEventListener('keydown', bumpActivity);
    window.addEventListener('touchstart', bumpActivity, { passive: true });

    const IDLE_LIMIT_MS = 90000;
    const WARN_WINDOW_MS = 15000;

    const timer = window.setInterval(() => {
      if (panelOpenRef.current || finalizing) {
        lastActivityRef.current = Date.now();
        setInactivityWarningSecs(null);
        return;
      }
      const elapsed = Date.now() - lastActivityRef.current;
      const remainingMs = IDLE_LIMIT_MS - elapsed;
      if (remainingMs <= 0) {
        setInactivityWarningSecs(null);
        resetToIdle();
      } else if (remainingMs <= WARN_WINDOW_MS) {
        setInactivityWarningSecs(Math.ceil(remainingMs / 1000));
      } else {
        setInactivityWarningSecs(null);
      }
    }, 1000);

    return () => {
      window.clearInterval(timer);
      window.removeEventListener('pointerdown', bumpActivity);
      window.removeEventListener('keydown', bumpActivity);
      window.removeEventListener('touchstart', bumpActivity);
    };
  }, [step, paymentStage, finalizing]);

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
    // Local visual fixture: no session restoration, camera, payment, upload or print.
    if (process.env.NODE_ENV === 'development' && ['styling', 'capture', 'payment'].includes(new URLSearchParams(window.location.search).get('preview') || '')) {
      designPreviewRef.current = true;
      if (new URLSearchParams(window.location.search).get('preview') === 'payment') { setBoothSettings(value => ({ ...value, isPaid: true, price: 25000 })); setStep('payment'); return; }
      if (new URLSearchParams(window.location.search).get('preview') === 'capture') {
        setBoothSettings(value => ({ ...value, mode: new URLSearchParams(window.location.search).get('mode') === 'burst' ? 'MODEL_1' : 'MODEL_2' }));
        setLayoutId(new URLSearchParams(window.location.search).get('mode') === 'burst' ? '2-cut' : 'polaroid');
        setStep('guidance'); return;
      }
      const samples = ['/photos/studio/gathering.jpg?v=20261217', '/photos/studio/friends.jpg?v=20261217', '/photos/studio/portrait.jpg?v=20261217', '/photos/studio/night.jpg?v=20261217', '/photos/studio/stage.jpg?v=20261217'];
      capturedTakesRef.current = samples;
      setCapturedTakes(samples);
      setStep('styling');
      renderPhotoStrip({ shots: samples, layout: '4-cut', style: 'powerplay-cream', title: 'POWERPLAY 3.0' }).then(result => setFinalStripUrl(result.dataUrl));
      return;
    }
    let restored = false;
    getPaymentConfig()
      .then(setPaymentConfig)
      .catch(() => {});

    getBoothSettings()
      .then((s) => {
        if (restored) return;
        setBoothSettings(s);
        const allowedL = s.allowedLayouts && s.allowedLayouts.length > 0
          ? BOOTH_LAYOUTS.filter((l) => s.allowedLayouts!.includes(l.id))
          : BOOTH_LAYOUTS;
        const allowedS = s.allowedStyles && s.allowedStyles.length > 0
          ? BOOTH_STYLES.filter((st) => s.allowedStyles!.includes(st.id))
          : BOOTH_STYLES;
        if (allowedL.some((l) => l.id === s.defaultLayout)) {
          setLayoutId(s.defaultLayout as BoothLayout);
        } else if (allowedL[0]) {
          setLayoutId(allowedL[0].id);
        }
        if (allowedS.some((st) => st.id === s.defaultStyle)) {
          setStyleId(s.defaultStyle as BoothStyleId);
        } else if (allowedS[0]) {
          setStyleId(allowedS[0].id);
        }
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
      restored = true;
      setSessionId(saved.sessionId);
      if (saved.paymentOrder?.orderId) {
        setPaymentOrder(saved.paymentOrder); setPaymentStage('QRIS'); setPaymentStatus('PENDING');
        setPaymentTimeLeft(Math.max(0, Math.floor((Date.parse(saved.paymentOrder.expiresAt || '') - Date.now()) / 1000)));
        if (saved.paymentOrder.qrContent) QRCode.toDataURL(saved.paymentOrder.qrContent, { width: 320, margin: 2 }).then(setPaymentQrDataUrl);
      }
      if (saved.sessionEventId) setSessionEventId(saved.sessionEventId);
      if (saved.layoutId) setLayoutId(saved.layoutId);
      if (saved.styleId) setStyleId(saved.styleId);
      if (saved.filterType) setFilterType(saved.filterType);
      if (saved.customCaption) setCustomCaption(saved.customCaption);
      const recoveredTake = (still: string): LivePhotoTake => ({ id: `recovered_${Date.now()}`, stillDataUrl: still, rawStillDataUrl: still, videoClipUrl: still, frames: [still], durationMs: 0, timestamp: Date.now() });
      if (saved.capturedTakes) {
        capturedTakesRef.current = saved.capturedTakes;
        setCapturedTakes(saved.capturedTakes);
        liveTakesRef.current = saved.capturedTakes.map(recoveredTake); setLiveTakes(liveTakesRef.current);
      }
      if (typeof saved.currentSlotIndex === 'number') setCurrentSlotIndex(saved.currentSlotIndex);
      if (saved.model2PendingTake) { setModel2PendingTake(saved.model2PendingTake); pendingLiveRef.current = recoveredTake(saved.model2PendingTake); }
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

  // Persist session state into IndexedDB whenever relevant photo state changes
  useEffect(() => {
    if (!sessionId || step === 'idle' || step === 'complete' || isRestoringRef.current) return;
    saveActiveSession({
      sessionId,
      sessionEventId,
      paymentOrder,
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
  }, [sessionId, sessionEventId, paymentOrder, step, currentSlotIndex, capturedTakes, model2PendingTake, layoutId, styleId, filterType, customCaption, boothSettings]);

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

  useEffect(() => {
    cameraAdapterRef.current = boothSettings.cameraAdapter || 'opencv';
  }, [boothSettings.cameraAdapter]);

  const refreshBridgeCameraStatus = useCallback(async () => {
    if (typeof window === 'undefined' || typeof fetch === 'undefined') return null;
    const controller = new AbortController();
    const timer = window.setTimeout(() => controller.abort(), 1500);
    try {
      const res = await fetch('http://127.0.0.1:8765/api/camera/status', { signal: controller.signal });
      if (!res.ok) {
        setBridgeOnline(false);
        return null;
      }
      const data = await res.json();
      setBridgeOnline(true);
      setBridgeCameraStatus(data);
      const usingExplicitBrowserCam =
        Boolean(selectedCameraIdRef.current) &&
        selectedCameraIdRef.current !== BRIDGE_DSLR_CAMERA_ID &&
        !bridgeStreamActiveRef.current;
      bridgeHardwareShutterRef.current = Boolean(
        data?.connected &&
        data?.supports_hardware_shutter &&
        (!usingExplicitBrowserCam || !data?.live_view_active)
      );
      bridgeLiveViewActiveRef.current = Boolean(data?.connected && data?.live_view_active);
      return data;
    } catch {
      setBridgeOnline(false);
      bridgeHardwareShutterRef.current = false;
      bridgeLiveViewActiveRef.current = false;
      return null;
    } finally {
      window.clearTimeout(timer);
    }
  }, []);

  const startCamera = async (overrideDeviceId?: string, forceRestart = false) => {
    if (designPreviewRef.current && new URLSearchParams(window.location.search).get('preview') !== 'capture') return;
    const explicitOverride = typeof overrideDeviceId === 'string' ? overrideDeviceId : undefined;
    const requestedForce = typeof forceRestart === 'boolean' ? forceRestart : false;

    if (explicitOverride !== undefined) {
      selectedCameraIdRef.current = explicitOverride;
      setSelectedCameraId(explicitOverride);
    }

    if (cameraOpeningRef.current) {
      if (requestedForce || explicitOverride !== undefined) {
        cameraEpochRef.current++;
      }
      return;
    }
    cameraOpeningRef.current = true;
    const epoch = cameraEpochRef.current;

    try {
      setCameraError(null);
      const bridgeStatus = await refreshBridgeCameraStatus();

      const explicitTargetId =
        explicitOverride !== undefined
          ? explicitOverride
          : selectedCameraIdRef.current || getSavedCameraDeviceId() || '';

      const bridgeHasHardwareShutter = Boolean(
        bridgeStatus?.connected && bridgeStatus?.supports_hardware_shutter && !designPreviewRef.current
      );
      const bridgeHasLiveView = Boolean(bridgeHasHardwareShutter && bridgeStatus?.live_view_active);
      const wantBridgeDslr =
        bridgeHasLiveView &&
        (explicitOverride === BRIDGE_DSLR_CAMERA_ID || explicitOverride === undefined);

      const currentTrack = streamRef.current?.getVideoTracks().find((t) => t.readyState === 'live');
      const currentDeviceId = currentTrack?.getSettings()?.deviceId || '';

      // Reuse active DSLR Hardware Bridge Live View stream if still healthy
      if (
        !requestedForce &&
        wantBridgeDslr &&
        bridgeStreamActiveRef.current &&
        streamRef.current &&
        streamRef.current.active
      ) {
        if (videoRef.current) {
          videoRef.current.srcObject = streamRef.current;
          videoRef.current.play().catch(() => {});
        }
        bridgeHardwareShutterRef.current = true;
        setUsingBridgeDslr(true);
        selectedCameraIdRef.current = BRIDGE_DSLR_CAMERA_ID;
        setSelectedCameraId(BRIDGE_DSLR_CAMERA_ID);
        setCameraActive(true);
        setCameraReady(true);
        return;
      }

      // Reuse live stream if active and matches requested target camera
      if (
        !requestedForce &&
        !wantBridgeDslr &&
        !bridgeStreamActiveRef.current &&
        streamRef.current &&
        streamRef.current.active &&
        currentTrack &&
        (!explicitTargetId || explicitTargetId === currentDeviceId)
      ) {
        if (videoRef.current) {
          videoRef.current.srcObject = streamRef.current;
          videoRef.current.play().catch(() => {});
        }
        setCameraActive(true);
        const devicesNow = await listBrowserVideoDevices();
        if (devicesNow.length > 0) setAvailableCameras(devicesNow);
        if (currentDeviceId) {
          selectedCameraIdRef.current = currentDeviceId;
          setSelectedCameraId(currentDeviceId);
        }
        return;
      }

      // Release previous stream before switching devices or forcing restart
      closeBridgeLiveView();
      if (streamRef.current) {
        streamRef.current.getTracks().forEach((t) => t.stop());
        streamRef.current = null;
        setCameraReady(false);
      }

      // Priority 1: Real Physical DSLR Live View via Hardware Bridge (digiCamControl / EDSDK :8765/ws/liveview)
      if (wantBridgeDslr) {
        const bridgeStream = await new Promise<MediaStream | null>((resolve) => {
          const canvas = document.createElement('canvas');
          canvas.width = 960;
          canvas.height = 640;
          const ctx = canvas.getContext('2d', { alpha: false });
          if (!ctx) { resolve(null); return; }
          ctx.fillStyle = '#0f172a';
          ctx.fillRect(0, 0, canvas.width, canvas.height);

          let settled = false;
          let decoding = false;
          const ws = new WebSocket('ws://127.0.0.1:8765/ws/liveview');
          ws.binaryType = 'blob';
          bridgeWsRef.current = ws;

          const finish = (result: MediaStream | null) => {
            if (settled) return;
            settled = true;
            window.clearTimeout(timer);
            resolve(result);
          };

          const timer = window.setTimeout(() => {
            try { ws.close(); } catch { /* ignore */ }
            if (bridgeWsRef.current === ws) bridgeWsRef.current = null;
            finish(null);
          }, 6500);

          ws.onmessage = async (ev) => {
            if (decoding || !(ev.data instanceof Blob)) return;
            decoding = true;
            try {
              const bmp = await createImageBitmap(ev.data);
              if (canvas.width !== bmp.width || canvas.height !== bmp.height) {
                canvas.width = bmp.width;
                canvas.height = bmp.height;
              }
              ctx.drawImage(bmp, 0, 0);
              bmp.close();
              if (!settled) {
                bridgeStreamActiveRef.current = true;
                finish(canvas.captureStream(24));
              }
            } catch {
              // skip corrupt/partial frame
            } finally {
              decoding = false;
            }
          };

          ws.onerror = () => {
            if (bridgeWsRef.current === ws) bridgeWsRef.current = null;
            bridgeStreamActiveRef.current = false;
            finish(null);
          };
          ws.onclose = () => {
            if (bridgeWsRef.current === ws) bridgeWsRef.current = null;
            bridgeStreamActiveRef.current = false;
            finish(null);
          };
        });

        if (epoch !== cameraEpochRef.current) {
          closeBridgeLiveView();
          bridgeStream?.getTracks().forEach((t) => t.stop());
          return;
        }

        if (bridgeStream) {
          streamRef.current = bridgeStream;
          bridgeHardwareShutterRef.current = true;
          setUsingBridgeDslr(true);
          selectedCameraIdRef.current = BRIDGE_DSLR_CAMERA_ID;
          setSelectedCameraId(BRIDGE_DSLR_CAMERA_ID);
          saveCameraDeviceId(BRIDGE_DSLR_CAMERA_ID);
          if (videoRef.current) {
            videoRef.current.srcObject = bridgeStream;
            videoRef.current.play().catch(() => {});
          }
          setCameraActive(true);
          setCameraReady(true);
          const devicesNow = await listBrowserVideoDevices();
          if (devicesNow.length > 0) setAvailableCameras(devicesNow);
          return;
        }
      }

      // If user explicitly picked a browser webcam, disable DSLR hardware shutter override;
      // if DSLR is connected without Live View (:5513 off), keep hardware shutter active on capture.
      if (explicitOverride && explicitOverride !== BRIDGE_DSLR_CAMERA_ID) {
        bridgeHardwareShutterRef.current = false;
      } else {
        bridgeHardwareShutterRef.current = bridgeHasHardwareShutter;
      }
      setUsingBridgeDslr(false);

      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        throw new Error('Browser tidak mendukung akses kamera webcam.');
      }

      const openStreamWithConstraints = async (targetId?: string | null): Promise<MediaStream> => {
        try {
          return await navigator.mediaDevices.getUserMedia({
            video: buildFlexibleVideoConstraints(targetId),
            audio: false,
          });
        } catch (firstErr: any) {
          if (
            targetId &&
            explicitOverride !== undefined &&
            firstErr?.name !== 'OverconstrainedError' &&
            firstErr?.name !== 'NotFoundError'
          ) {
            throw firstErr;
          }
          try {
            return await navigator.mediaDevices.getUserMedia({
              video: buildFlexibleVideoConstraints(null),
              audio: false,
            });
          } catch {
            return await navigator.mediaDevices.getUserMedia({
              video: true,
              audio: false,
            });
          }
        }
      };

      let stream: MediaStream;
      if (designPreviewRef.current && new URLSearchParams(window.location.search).get('preview') === 'capture') {
        const image = new Image(); image.src = '/photos/studio/friends.jpg?v=20261217'; await image.decode();
        const fixture = document.createElement('canvas'); fixture.width = 1280; fixture.height = 720;
        fixture.getContext('2d')?.drawImage(image, 0, 0, 1280, 720);
        stream = fixture.captureStream(12);
      } else {
        const adapterHint = bridgeStatus?.adapter || cameraAdapterRef.current || boothSettings.cameraAdapter || 'auto';
        const browserTargetId = explicitTargetId === BRIDGE_DSLR_CAMERA_ID ? '' : explicitTargetId;
        const preDevices = await listBrowserVideoDevices();
        const labeledPre = preDevices.filter((d) => Boolean(d.deviceId));
        const prePreferred = pickPreferredBrowserCamera(labeledPre, browserTargetId || null, adapterHint);

        stream = await openStreamWithConstraints(prePreferred?.deviceId || null);
        if (epoch !== cameraEpochRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }

        // After permission is granted, enumerate with full labels & auto-prefer connected external camera if available
        const postDevices = await listBrowserVideoDevices();
        if (postDevices.length > 0) setAvailableCameras(postDevices);

        const openedId = stream.getVideoTracks()[0]?.getSettings()?.deviceId || '';
        const postPreferred = pickPreferredBrowserCamera(postDevices, browserTargetId || null, adapterHint);

        if (
          postPreferred?.deviceId &&
          postPreferred.deviceId !== openedId &&
          (!browserTargetId || browserTargetId === postPreferred.deviceId)
        ) {
          stream.getTracks().forEach((track) => track.stop());
          try {
            stream = await navigator.mediaDevices.getUserMedia({
              video: buildFlexibleVideoConstraints(postPreferred.deviceId),
              audio: false,
            });
          } catch (switchErr) {
            if (browserTargetId) throw switchErr;
            // Fallback gracefully to the previously working camera in auto mode
            stream = await openStreamWithConstraints(openedId || null);
          }
        }
      }

      if (epoch !== cameraEpochRef.current) { stream.getTracks().forEach(track => track.stop()); return; }
      streamRef.current = stream;
      const activeId = stream.getVideoTracks()[0]?.getSettings()?.deviceId || '';
      if (activeId) {
        selectedCameraIdRef.current = activeId;
        setSelectedCameraId(activeId);
      }
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        videoRef.current.play().catch(() => {});
      }
      setCameraActive(true);
    } catch (err: any) {
      if (epoch !== cameraEpochRef.current) return;
      console.error('Camera access error:', err);
      const msg =
        err.name === 'NotAllowedError'
          ? 'Izin kamera ditolak. Klik ikon kamera/gembok di address bar browser dan pilih "Izinkan" (Allow).'
          : err.name === 'NotFoundError'
          ? 'Kamera tidak ditemukan. Pastikan webcam atau Sony A6000 terpasang dan terdeteksi.'
          : err.name === 'NotReadableError'
          ? 'Kamera sedang digunakan oleh aplikasi lain (mis. Imaging Edge Desktop atau tab lain). Tutup aplikasi tersebut dan klik Coba Lagi.'
          : err.message || 'Gagal mengakses kamera.';
      setCameraError(msg);
      setCameraActive(false);
    } finally { cameraOpeningRef.current = false; if (epoch !== cameraEpochRef.current && ['guidance', 'capturing'].includes(stepRef.current)) void startCamera(); }
  };

  const handleSelectBrowserCamera = (deviceId: string) => {
    selectedCameraIdRef.current = deviceId;
    setSelectedCameraId(deviceId);
    saveCameraDeviceId(deviceId);
    if (['guidance', 'capturing'].includes(stepRef.current)) {
      void startCamera(deviceId, true);
    }
  };

  const handleRefreshCameras = async () => {
    setRefreshingCamera(true);
    try {
      const controller = new AbortController();
      const timer = window.setTimeout(() => controller.abort(), 3000);
      try {
        await fetch('http://127.0.0.1:8765/api/camera/switch', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ adapter: 'auto' }),
          signal: controller.signal,
        });
      } catch {
        // Bridge may be offline or busy; fall back to normal status probe
      } finally {
        window.clearTimeout(timer);
      }
      await startCamera(undefined, true);
    } finally {
      setRefreshingCamera(false);
    }
  };

  const stopCamera = () => {
    cameraEpochRef.current++; setCameraReady(false);
    abortActiveLiveRecorder();
    closeBridgeLiveView();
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

  useEffect(() => () => {
    captureCoordinator.current.reset(); cameraEpochRef.current++;
    abortActiveLiveRecorder();
    closeBridgeLiveView();
    streamRef.current?.getTracks().forEach(track => track.stop());
    if (countdownTimerRef.current) clearInterval(countdownTimerRef.current);
  }, [closeBridgeLiveView]);

  // Keep camera alive & re-bind whenever entering capture step
  useEffect(() => {
    if (step === 'capturing' || step === 'guidance') {
      if (!streamRef.current || !streamRef.current.active) {
        startCamera();
      } else if (videoRef.current && videoRef.current.srcObject !== streamRef.current) {
        videoRef.current.srcObject = streamRef.current;
        videoRef.current.play().catch(() => {});
      }
      void refreshBridgeCameraStatus();
    }
  }, [step]);

  // Live Camera Eye-Catcher on Idle Welcome Screen (DSLR Bridge first, silent webcam fallback, zero conflict with capture)
  useEffect(() => {
    const canRun =
      step === 'idle' &&
      idleLivePreviewEnabled &&
      isPageVisible &&
      !designPreviewRef.current &&
      !terminalPanelOpen &&
      !isAdminDrawerOpen &&
      !showCancelDialog;

    if (!canRun) {
      stopIdlePreviewImmediate();
      setIdlePreviewMode('sample');
      return;
    }

    let cancelled = false;
    let retryTimer: number | null = null;
    let staleTimer: number | null = null;
    let connectTimer: number | null = null;
    let lastFrameAt = 0;

    const clearTimers = () => {
      if (retryTimer !== null) { window.clearTimeout(retryTimer); retryTimer = null; }
      if (staleTimer !== null) { window.clearInterval(staleTimer); staleTimer = null; }
      if (connectTimer !== null) { window.clearTimeout(connectTimer); connectTimer = null; }
    };

    const scheduleRetry = (delayMs = 4000) => {
      if (cancelled) return;
      if (retryTimer !== null) window.clearTimeout(retryTimer);
      retryTimer = window.setTimeout(() => {
        retryTimer = null;
        if (!cancelled) void connectIdlePreview();
      }, delayMs);
    };

    const connectIdlePreview = async () => {
      clearTimers();
      stopIdlePreviewImmediate();
      if (cancelled) return;

      const savedId = selectedCameraIdRef.current || getSavedCameraDeviceId() || '';
      const wantsBridge = !savedId || savedId === BRIDGE_DSLR_CAMERA_ID;
      const bridgeStatus = await refreshBridgeCameraStatus();
      if (cancelled) return;

      // Priority 1: Local Hardware Bridge DSLR Live View (Canon EOS 700D Native EDSDK / digiCamControl)
      if (
        wantsBridge &&
        bridgeStatus?.connected &&
        bridgeStatus?.live_view_active &&
        !bridgeStatus?.is_standby_splash
      ) {
        try {
          const ws = new WebSocket('ws://127.0.0.1:8765/ws/liveview');
          ws.binaryType = 'blob';
          idleWsRef.current = ws;
          let decoding = false;
          let gotFirstFrame = false;
          const cleanModel =
            String(bridgeStatus.model || 'DSLR')
              .replace(/\s*\(Native EDSDK\)\s*/i, '')
              .replace(/\s*\(digiCamControl[^)]*\)\s*/i, '')
              .trim() || 'DSLR';

          connectTimer = window.setTimeout(() => {
            if (!cancelled && !gotFirstFrame && idleWsRef.current === ws) {
              try { ws.close(); } catch { /* ignore */ }
            }
          }, 5000);

          staleTimer = window.setInterval(() => {
            if (!cancelled && gotFirstFrame && Date.now() - lastFrameAt > 5000 && idleWsRef.current === ws) {
              try { ws.close(); } catch { /* ignore */ }
            }
          }, 2500);

          ws.onmessage = async (ev) => {
            if (cancelled || decoding || !(ev.data instanceof Blob)) return;
            const canvas = idleCanvasRef.current;
            if (!canvas) return;
            decoding = true;
            try {
              const bmp = await createImageBitmap(ev.data);
              try {
                if (cancelled) return;
                if (canvas.width !== bmp.width || canvas.height !== bmp.height) {
                  canvas.width = bmp.width;
                  canvas.height = bmp.height;
                }
                const ctx = canvas.getContext('2d', { alpha: false });
                if (ctx) {
                  ctx.drawImage(bmp, 0, 0);
                  lastFrameAt = Date.now();
                  if (!gotFirstFrame) {
                    gotFirstFrame = true;
                    if (connectTimer !== null) { window.clearTimeout(connectTimer); connectTimer = null; }
                    setIdlePreviewLabel(cleanModel);
                    setIdleCameraNeedsClick(false);
                    setIdlePreviewMode('bridge');
                  }
                }
              } finally {
                bmp.close();
              }
            } catch {
              // Skip transient malformed frame
            } finally {
              decoding = false;
            }
          };

          ws.onerror = () => {
            if (idleWsRef.current === ws) {
              try { ws.close(); } catch { /* ignore */ }
            }
          };

          ws.onclose = () => {
            if (idleWsRef.current === ws) idleWsRef.current = null;
            clearTimers();
            if (!cancelled) {
              setIdlePreviewMode('sample');
              scheduleRetry(4000);
            }
          };
          return;
        } catch {
          stopIdlePreviewImmediate();
        }
      }

      // Priority 2: Browser Webcam Fallback (silent when permission granted or camera saved, or explicit click)
      if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia) {
        setIdlePreviewMode('sample');
        setIdleCameraNeedsClick(false);
        scheduleRetry(6000);
        return;
      }

      let camPerm: 'granted' | 'prompt' | 'denied' | 'unknown' = 'unknown';
      try {
        const permStatus = await navigator.permissions?.query?.({ name: 'camera' as PermissionName });
        if (permStatus?.state === 'granted' || permStatus?.state === 'prompt' || permStatus?.state === 'denied') {
          camPerm = permStatus.state;
        }
      } catch { /* Safari/older browsers do not support permissions.query('camera') */ }
      if (cancelled) return;

      const hasExplicitBrowserCam = Boolean(savedId && savedId !== BRIDGE_DSLR_CAMERA_ID);
      const shouldTryWebcam =
        idleManualWebcamTriggerRef.current ||
        camPerm === 'granted' ||
        hasExplicitBrowserCam;

      if (camPerm === 'denied') {
        idleManualWebcamTriggerRef.current = false;
        setIdlePreviewMode('sample');
        setIdleCameraNeedsClick(false);
        scheduleRetry(8000);
        return;
      }

      if (!shouldTryWebcam) {
        setIdlePreviewMode('sample');
        setIdleCameraNeedsClick(true);
        scheduleRetry(5000);
        return;
      }

      idleManualWebcamTriggerRef.current = false;
      try {
        const adapterHint = bridgeStatus?.adapter || cameraAdapterRef.current || 'auto';
        const browserTargetId = savedId === BRIDGE_DSLR_CAMERA_ID ? '' : savedId;
        const devices = await listBrowserVideoDevices();
        const preferred = pickPreferredBrowserCamera(
          devices.filter((d) => Boolean(d.deviceId)),
          browserTargetId || null,
          adapterHint
        );
        let stream: MediaStream;
        try {
          stream = await navigator.mediaDevices.getUserMedia({
            video: buildFlexibleVideoConstraints(preferred?.deviceId || null),
            audio: false,
          });
        } catch {
          stream = await navigator.mediaDevices.getUserMedia({
            video: true,
            audio: false,
          });
        }

        if (cancelled) {
          stream.getTracks().forEach((t) => t.stop());
          return;
        }

        idleStreamRef.current = stream;
        const videoEl = idleVideoRef.current;
        if (videoEl) {
          videoEl.srcObject = stream;
          await videoEl.play().catch(() => {});
        }
        if (cancelled) {
          stopIdlePreviewImmediate();
          return;
        }

        const primaryTrack = stream.getVideoTracks()[0];
        const cleanLabel =
          (primaryTrack?.label || '')
            .replace(/\s*\([0-9a-f]{4}:[0-9a-f]{4}\)\s*$/i, '')
            .trim() || 'Webcam';
        setIdlePreviewLabel(cleanLabel);
        setIdleCameraNeedsClick(false);
        setIdlePreviewMode('webcam');

        if (primaryTrack) {
          primaryTrack.onended = () => {
            if (!cancelled) {
              stopIdlePreviewImmediate();
              setIdlePreviewMode('sample');
              scheduleRetry(4000);
            }
          };
        }
      } catch {
        stopIdlePreviewImmediate();
        setIdlePreviewMode('sample');
        scheduleRetry(6000);
      }
    };

    void connectIdlePreview();

    return () => {
      cancelled = true;
      clearTimers();
      stopIdlePreviewImmediate();
      setIdlePreviewMode('sample');
    };
  }, [
    step,
    idleLivePreviewEnabled,
    isPageVisible,
    terminalPanelOpen,
    isAdminDrawerOpen,
    showCancelDialog,
    selectedCameraId,
    idleLiveRetryNonce,
    refreshBridgeCameraStatus,
    stopIdlePreviewImmediate,
  ]);

  // Listen for camera selection changes from Admin Drawer and hot-plug USB devicechange events
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const handleExternalCameraChanged = (ev: Event) => {
      const detailId = (ev as CustomEvent<{ deviceId?: string }>)?.detail?.deviceId ?? '';
      if (detailId !== selectedCameraIdRef.current) {
        selectedCameraIdRef.current = detailId;
        setSelectedCameraId(detailId);
        if (['guidance', 'capturing'].includes(stepRef.current)) {
          void startCamera(detailId, true);
        }
      }
    };
    const handleDeviceChange = () => {
      void listBrowserVideoDevices().then((devices) => {
        if (devices.length > 0) setAvailableCameras(devices);
        if (['guidance', 'capturing'].includes(stepRef.current) && !streamRef.current?.active) {
          void startCamera();
        }
      });
      void refreshBridgeCameraStatus();
    };
    window.addEventListener(CAMERA_CHANGED_EVENT, handleExternalCameraChanged);
    navigator.mediaDevices?.addEventListener?.('devicechange', handleDeviceChange);
    return () => {
      window.removeEventListener(CAMERA_CHANGED_EVENT, handleExternalCameraChanged);
      navigator.mediaDevices?.removeEventListener?.('devicechange', handleDeviceChange);
    };
  }, [refreshBridgeCameraStatus]);

  // 3. Hardware Trigger & Keyboard Listeners (Spacebar & F12)
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Native controls keep their own keyboard activation; shortcuts must not steal it.
      if (terminalPanelOpen || showCancelDialog || isAdminDrawerOpen || (e.target instanceof Element && e.target.closest('button,a,input,textarea,select,[contenteditable="true"],[role="dialog"]'))) return;
      // Secret Admin shortcut: Ctrl+Shift+A
      if (e.ctrlKey && e.shiftKey && e.key.toLowerCase() === 'a') {
        e.preventDefault();
        setIsAdminDrawerOpen(true);
        return;
      }

      // Shutter Trigger (Spacebar, Enter, or F12)
      if ((e.code === 'Space' || e.key === 'Enter' || e.key === 'F12') && !e.repeat) {
        if (step === 'idle' && e.code === 'Space') {
          e.preventDefault();
          handleStartSession();
        } else if (step === 'capturing') {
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
  }, [step, isCapturingShot, boothSettings.mode, countdown, useCountdown, model2PendingTake, currentSlotIndex, capturedTakes, layoutId, showCancelDialog, isAdminDrawerOpen, terminalPanelOpen]);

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

  // Countdown & Shutter Trigger (Records Live Photo continuously during countdown!)
  const startCountdownAndShoot = () => {
    if (capturedTakesRef.current.length >= getBoothLayout(layoutId).shots) return;
    if (stepRef.current !== 'capturing' || captureCoordinator.current.busy || captureCoordinator.current.isClosing || countdownTimerRef.current || panelOpenRef.current) return;
    const video = videoRef.current;
    if (!video || video.readyState < 2 || !video.videoWidth) return;
    if (!useCountdown) { void triggerShutter(); return; }

    const totalSeconds = liveDurationSecRef.current;
    abortActiveLiveRecorder();
    activeLiveRecorderRef.current = startCountdownLiveRecording(video, streamRef.current, {
      durationMs: totalSeconds * 1000,
      mirror: mirrorPreviewRef.current,
    });

    let count = totalSeconds;
    setCountdown(count);
    boothSound.playCountdownBeep(count === 1);
    countdownTimerRef.current = setInterval(() => {
      if (panelOpenRef.current || stepRef.current !== 'capturing') {
        clearInterval(countdownTimerRef.current);
        countdownTimerRef.current = null;
        setCountdown(null);
        abortActiveLiveRecorder();
        return;
      }
      count -= 1;
      if (count <= 0) {
        clearInterval(countdownTimerRef.current); countdownTimerRef.current = null; setCountdown(null);
        void triggerShutter();
      } else { setCountdown(count); boothSound.playCountdownBeep(count === 1); }
    }, 1000);
  };

  // 4. Shutter Trigger
  const triggerShutter = () => captureCoordinator.current.run(async isCurrent => {
    if (capturedTakesRef.current.length >= getBoothLayout(layoutId).shots) {
      abortActiveLiveRecorder();
      return;
    }
    if (stepRef.current !== 'capturing' || !videoRef.current || !streamRef.current || panelOpenRef.current) {
      abortActiveLiveRecorder();
      return;
    }
    const video = videoRef.current;
    if (video.readyState < 2 || !video.videoWidth || !video.videoHeight) {
      abortActiveLiveRecorder();
      return;
    }
    setIsCapturingShot(true); setIsFlashing(true); boothSound.playShutterSound();
    setTimeout(() => { if (isCurrent()) setIsFlashing(false); }, 150);
    try {
      let still: string | null = null;

      // Priority 1: Fire REAL physical DSLR shutter via Hardware Bridge (:8765/api/camera/capture -> Canon 700D / digiCamControl)
      if (bridgeHardwareShutterRef.current && !designPreviewRef.current) {
        const hwController = new AbortController();
        const hwTimer = window.setTimeout(() => hwController.abort(), 11000);
        try {
          const hwResp = await fetch('http://127.0.0.1:8765/api/camera/capture', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({
              generate_clip: false,
              mirror: mirrorPreviewRef.current,
              return_base64: true,
              max_dim: 2400,
            }),
            signal: hwController.signal,
          });
          if (hwResp.ok) {
            const hwData = await hwResp.json();
            if (hwData?.success && typeof hwData?.image_base64 === 'string' && hwData.image_base64.startsWith('data:image/')) {
              still = hwData.image_base64;
            }
          }
        } catch (hwErr) {
          console.warn('[Photobooth] Hardware DSLR shutter fallback to Live View frame:', hwErr);
        } finally {
          window.clearTimeout(hwTimer);
        }
      }

      // Fallback: Grab crisp frame from active <video> stream (EOS Webcam Utility / Webcam / Live View)
      if (!still) {
        const canvas = document.createElement('canvas');
        canvas.width = video.videoWidth; canvas.height = video.videoHeight;
        const ctx = canvas.getContext('2d', { alpha: false });
        if (!ctx) throw new Error('Kamera belum siap. Coba lagi. / Camera not ready. Try again.');
        if (mirrorPreviewRef.current) {
          ctx.translate(canvas.width, 0);
          ctx.scale(-1, 1);
        }
        ctx.drawImage(video, 0, 0);
        still = canvas.toDataURL('image/jpeg', .96);
      }
      let live: LivePhotoTake;
      const countdownRecorder = activeLiveRecorderRef.current;
      activeLiveRecorderRef.current = null;
      if (countdownRecorder) {
        try {
          live = await countdownRecorder.finish(still);
        } catch {
          live = { id: `still_${Date.now()}`, stillDataUrl: still, rawStillDataUrl: still, videoClipUrl: still, frames: [still], durationMs: liveDurationSecRef.current * 1000, timestamp: Date.now() };
        }
      } else {
        try {
          live = await recordLivePhotoTake(video, streamRef.current, {
            durationMs: liveDurationSecRef.current * 1000,
            mirror: mirrorPreviewRef.current,
          });
        } catch {
          live = { id: `still_${Date.now()}`, stillDataUrl: still, rawStillDataUrl: still, videoClipUrl: still, frames: [still], durationMs: 0, timestamp: Date.now() };
        }
      }
      if (!isCurrent()) { cleanupLivePhotoTakes([live]); return; }
      if (boothSettings.mode === 'MODEL_1') {
        const takes = [...capturedTakesRef.current, still];
        capturedTakesRef.current = takes; setCapturedTakes(takes);
        liveTakesRef.current = [...liveTakesRef.current, live]; setLiveTakes(liveTakesRef.current);
        setCurrentSlotIndex(Math.min(takes.length, getBoothLayout(layoutId).shots - 1));
      } else {
        pendingLiveRef.current = live; setModel2PendingTake(still); setStep('review');
      }
    } catch (error) { if (isCurrent()) setFlowNotice(error instanceof Error ? error.message : 'Foto belum tersimpan. Coba lagi. / Photo not saved. Try again.'); }
    finally { if (isCurrent()) setIsCapturingShot(false); }
  });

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
    if (designPreviewRef.current || terminalPanelOpen || showCancelDialog || isAdminDrawerOpen || finalizing || (step === 'capturing' && !cameraReady) || (step !== 'capturing' && step !== 'styling')) return;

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
  }, [step, terminalPanelOpen, showCancelDialog, isAdminDrawerOpen, finalizing, cameraReady]);

  // Handle phase timeout cleanly when countdown reaches 0 without reducer side-effects
  useEffect(() => {
    if (phaseSecondsLeft === 0) {
      if (step === 'capturing' && cameraActive && !panelOpenRef.current) {
        finishCapturePhase();
      } else if (step === 'styling' && !panelOpenRef.current) {
        finalizeAndGenerateQR();
      }
    }
  }, [phaseSecondsLeft, step, terminalPanelOpen, showCancelDialog, isAdminDrawerOpen]);

  const currentUploadJob = qrResult?.sessionId
    ? queueStatus.jobs?.find((j) => j.sessionId === qrResult.sessionId)
    : undefined;
  const isCurrentUploadActive = Boolean(
    step === 'complete' &&
    qrResult &&
    qrResult.uploadStatus !== 'COMPLETED' &&
    (!currentUploadJob || currentUploadJob.status === 'pending' || currentUploadJob.status === 'uploading')
  );

  useEffect(() => {
    if (step !== 'complete' || terminalPanelOpen || isAdminDrawerOpen || isCurrentUploadActive) return;
    const timer = setInterval(() => setAutoResetSeconds(value => Math.max(0, value - 1)), 1000);
    return () => clearInterval(timer);
  }, [step, terminalPanelOpen, isAdminDrawerOpen, isCurrentUploadActive]);
  useEffect(() => { if (step === 'complete' && autoResetSeconds === 0 && !panelOpenRef.current && !isCurrentUploadActive) resetToIdle(); }, [step, autoResetSeconds, isCurrentUploadActive]);

  // Review timer has no side effects inside React state updater callbacks.
  useEffect(() => {
    if (step !== 'review' || !model2PendingTake || terminalPanelOpen || showCancelDialog || isAdminDrawerOpen) return;
    setReviewSecondsLeft(30);
    const tick = setInterval(() => setReviewSecondsLeft(value => Math.max(0, value - 1)), 1000);
    return () => clearInterval(tick);
  }, [step, model2PendingTake, terminalPanelOpen, showCancelDialog, isAdminDrawerOpen]);
  useEffect(() => { if (step === 'review' && reviewSecondsLeft === 0 && !panelOpenRef.current) handleAcceptModel2Shot(); }, [reviewSecondsLeft, step]);

  // Both modes prepare one countdown at a time; burst stops at the chosen slot count.
  useEffect(() => {
    if (step !== 'capturing' || !cameraReady || isCapturingShot || countdown !== null || terminalPanelOpen || showCancelDialog || isAdminDrawerOpen || finishingCaptureRef.current) return;
    const timer = setTimeout(() => {
      if (capturedTakesRef.current.length >= getBoothLayout(layoutId).shots) void finishCapturePhase();
      else startCountdownAndShoot();
    }, boothSettings.mode === 'MODEL_1' && capturedTakes.length ? Math.max(600, (boothSettings.autoBurstInterval || 4) * 1000 - 2000) : 800);
    return () => clearTimeout(timer);
  }, [step, cameraReady, isCapturingShot, capturedTakes.length, countdown, layoutId, terminalPanelOpen, showCancelDialog, isAdminDrawerOpen]);

  // Start Session (User clicks "SENTUH UNTUK MULAI")
  const handleStartSession = async () => {
    if (startingRef.current) return;
    startingRef.current = true; paymentAdvanceRef.current = false;
    stopIdlePreviewImmediate();
    setIdlePreviewMode('sample');
    captureCoordinator.current.reset(); finishingCaptureRef.current = false; setFlowNotice('');
    abortActiveLiveRecorder();
    pendingLiveRef.current = null; liveTakesRef.current = [];
    try {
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

    if (designPreviewRef.current) { setStep('guidance'); return; }

    // Call start session API
    let activeSessionId = '';
    let activeEventId: string | undefined = undefined;
    try {
      const res = await startBoothSession({
        mode: boothSettings.mode,
        eventSlug: (boothSettings as any).activeEventSlug || 'powerplay-3',
      });
      activeSessionId = res.sessionId;
      activeEventId = res.eventId || undefined;
      setSessionId(res.sessionId);
      setSessionEventId(res.eventId || undefined);
    } catch (err) {
      setCameraError(err instanceof Error ? err.message : 'Gagal memulai sesi. Silakan coba kembali.');
      setIdleLiveRetryNonce((n) => n + 1);
      return;
    }

    // Check if Paid mode is enabled
    if (boothSettings.isPaid) {
      getPaymentConfig().then(setPaymentConfig).catch(() => {});
      setPaymentStage('CONFIRMATION');
      setPaymentStatus('IDLE');
      setPaymentOrder(null);
      setPaymentQrDataUrl(null);
      setPaymentError(null);
      setQrImgError(false);
      setCopiedQrUrl(false);
      setStep('payment');
      return;
    }

    setStep('guidance');
    setPhaseSecondsLeft(boothSettings.captureDuration || 60);
    } finally { startingRef.current = false; }
  };

  const ensureSessionWithTicket = async (forceNew = false): Promise<{ sid: string; evId?: string }> => {
    if (!forceNew && sessionId && getStoredPaymentTicket(sessionId)) {
      return { sid: sessionId, evId: sessionEventId };
    }
    const fresh = await startBoothSession({
      mode: boothSettings.mode,
      eventSlug: (boothSettings as any).activeEventSlug || 'powerplay-3',
    });
    setSessionId(fresh.sessionId);
    setSessionEventId(fresh.eventId || undefined);
    return { sid: fresh.sessionId, evId: fresh.eventId || undefined };
  };

  const handleProceedToQris = async () => {
    if (designPreviewRef.current || isGeneratingPayment) return;
    setIsGeneratingPayment(true);
    setPaymentError(null);
    setQrImgError(false);
    setCopiedQrUrl(false);
    try {
      let { sid, evId } = await ensureSessionWithTicket(false);
      let order: CreatePaymentOrderResponse;
      try {
        order = await createPaymentOrder({
          sessionId: sid,
          eventId: evId,
        });
      } catch (firstErr: any) {
        if (/tiket sesi tidak valid/i.test(String(firstErr?.message || ''))) {
          ({ sid, evId } = await ensureSessionWithTicket(true));
          order = await createPaymentOrder({ sessionId: sid, eventId: evId });
        } else {
          throw firstErr;
        }
      }

      if (order.status === 'PAID') { handleProceedAfterPayment(); return; }
      if (order.status === 'NOT_REQUIRED') {
        setStep('guidance');
        setPhaseSecondsLeft(boothSettings.captureDuration || 60);
        return;
      }
      if (order.isPaid && order.status === 'PENDING' && (order.qrContent || order.snapToken)) {
        setPaymentOrder(order);
        setPaymentStatus('PENDING');
        setPaymentTimeLeft(Math.max(0, Math.floor((Date.parse(order.expiresAt || '') - Date.now()) / 1000)));

        if (order.qrContent) {
          const qrData = await QRCode.toDataURL(order.qrContent, {
            width: 320,
            margin: 2,
            color: { dark: '#233958', light: '#FFFFFF' },
          });
          setPaymentQrDataUrl(qrData);
        } else {
          setPaymentQrDataUrl(null);
        }
        setPaymentStage('QRIS');
      } else {
        throw new Error('Kode pembayaran sudah tidak aktif. Hubungi petugas sebelum memulai sesi baru.');
      }
    } catch (payErr: any) {
      console.error('[Payment Init Error]:', payErr);
      setPaymentError(payErr instanceof Error ? payErr.message : 'Gagal menyiapkan pembayaran.');
    } finally {
      setIsGeneratingPayment(false);
    }
  };

  const handleProceedAfterPayment = () => {
    if (paymentAdvanceRef.current) return;
    paymentAdvanceRef.current = true;
    setPaymentStatus('PAID');
    confetti({
      particleCount: 80,
      spread: 70,
      origin: { y: 0.6 },
      colors: ['#233958', '#FFCF36', '#E53935', '#5076AE'],
    });
    // Stay on payment screen showing the explicit "Mulai Sesi Foto" button
    // so visitors can get ready comfortably instead of jumping straight into capture.
  };

  const handleEnterBoothAfterPaid = () => {
    setStep('guidance');
    setPhaseSecondsLeft(boothSettings.captureDuration || 60);
  };

  const handleCancelPayment = () => {
    setPaymentOrder(null);
    setPaymentQrDataUrl(null);
    setPaymentStatus('IDLE');
    setShowBypassModal(false);
    setBypassPin('');
    setBypassNote('');
    setBypassError(null);
    clearActiveSession();
    setStep('idle');
  };

  const handleOperatorBypassSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (bypassBusy) return;
    setBypassBusy(true);
    setBypassError(null);
    try {
      let { sid } = await ensureSessionWithTicket(false);
      try {
        await operatorBypassPayment({
          sessionId: sid,
          pin: bypassPin.trim(),
          method: bypassMethod,
          note: bypassNote.trim() || undefined,
        });
      } catch (firstErr: any) {
        if (/tiket sesi tidak valid/i.test(String(firstErr?.message || ''))) {
          ({ sid } = await ensureSessionWithTicket(true));
          await operatorBypassPayment({
            sessionId: sid,
            pin: bypassPin.trim(),
            method: bypassMethod,
            note: bypassNote.trim() || undefined,
          });
        } else {
          throw firstErr;
        }
      }
      setShowBypassModal(false);
      setBypassPin('');
      setBypassNote('');
      handleProceedAfterPayment();
    } catch (err: any) {
      setBypassError(err?.message || (language === 'id' ? 'PIN Operator salah atau gagal memproses.' : 'Invalid operator PIN.'));
    } finally {
      setBypassBusy(false);
    }
  };

  // Load Midtrans Snap.js dynamically when Snap channel is active
  useEffect(() => {
    const snapUrl = paymentOrder?.midtrans?.snapJsUrl;
    const clientKey = paymentOrder?.midtrans?.clientKey;
    if (
      paymentOrder?.gateway !== 'MIDTRANS' ||
      paymentOrder?.channel !== 'snap' ||
      !paymentOrder?.snapToken ||
      !snapUrl ||
      !clientKey
    ) {
      return;
    }
    if (window.snap) {
      setSnapReady(true);
      return;
    }
    const existing = document.querySelector<HTMLScriptElement>('script[data-cam-midtrans-snap="true"]');
    if (existing && existing.src === snapUrl) {
      const onLoad = () => setSnapReady(true);
      existing.addEventListener('load', onLoad);
      return () => existing.removeEventListener('load', onLoad);
    }
    if (existing) existing.remove();
    const script = document.createElement('script');
    script.src = snapUrl;
    script.setAttribute('data-client-key', clientKey);
    script.setAttribute('data-cam-midtrans-snap', 'true');
    script.async = true;
    script.onload = () => setSnapReady(true);
    document.body.appendChild(script);
  }, [paymentOrder?.gateway, paymentOrder?.channel, paymentOrder?.snapToken, paymentOrder?.midtrans?.snapJsUrl, paymentOrder?.midtrans?.clientKey]);

  // Payment Polling Effect
  useEffect(() => {
    if (step !== 'payment' || !paymentOrder?.orderId || paymentStatus !== 'PENDING') {
      return;
    }

    const timer = setInterval(async () => {
      try {
        const res = await checkPaymentStatus(paymentOrder.orderId!, sessionId!);
        if (res.status === 'PAID') {
          clearInterval(timer);
          handleProceedAfterPayment();
        } else if (res.status === 'EXPIRED') {
          clearInterval(timer);
          setPaymentStatus('EXPIRED');
        }
      } catch {
        // Polling retry
      }
    }, 2000);

    const countdownTimer = setInterval(() => {
      setPaymentTimeLeft((prev) => {
        if (prev <= 1) {
          clearInterval(countdownTimer);
          setPaymentStatus('EXPIRED');
          return 0;
        }
        return prev - 1;
      });
    }, 1000);

    return () => {
      clearInterval(timer);
      clearInterval(countdownTimer);
    };
  }, [step, paymentOrder?.orderId, paymentStatus]);

  // Guidance -> Capturing
  const handleProceedToCapture = () => {
    if (!cameraReady || cameraError) return;
    captureCoordinator.current.reset();
    setStep('capturing');
    setPhaseSecondsLeft(boothSettings.captureDuration || 60);
  };

  // Model 2: Accept or Retake
  const handleAcceptModel2Shot = () => {
    if (panelOpenRef.current) return;
    if (!model2PendingTake || !pendingLiveRef.current || finishingCaptureRef.current) return;
    const photo = model2PendingTake; const live = pendingLiveRef.current;
    pendingLiveRef.current = null; setModel2PendingTake(null);
    const takes = [...capturedTakesRef.current, photo];
    capturedTakesRef.current = takes; setCapturedTakes(takes);
    liveTakesRef.current = [...liveTakesRef.current, live]; setLiveTakes(liveTakesRef.current);
    if (takes.length >= getBoothLayout(layoutId).shots) void finishCapturePhase();
    else { setCurrentSlotIndex(takes.length); setStep('capturing'); }
  };
  const handleRetakeModel2Shot = () => {
    if (panelOpenRef.current) return;
    if (pendingLiveRef.current) cleanupLivePhotoTakes([pendingLiveRef.current]);
    pendingLiveRef.current = null; setModel2PendingTake(null); setStep('capturing');
  };
  const finishCapturePhase = async () => {
    if (finishingCaptureRef.current) return;
    finishingCaptureRef.current = true;
    const generation = captureCoordinator.current.version;
    if (countdownTimerRef.current) { clearInterval(countdownTimerRef.current); countdownTimerRef.current = null; }
    setCountdown(null);
    try {
      // The in-flight take must settle before photos/live clips are selected.
      await captureCoordinator.current.close();
      if (generation !== captureCoordinator.current.version || stepRef.current === 'idle') return;
      const needed = getBoothLayout(layoutId).shots;
      const takes = capturedTakesRef.current.slice(0, needed);
      if (takes.length < needed) {
        setFlowNotice(language === 'id' ? `Masih perlu ${needed - takes.length} foto. Sesi dilanjutkan.` : `${needed - takes.length} more photos needed. Continuing the session.`);
        finishingCaptureRef.current = false; captureCoordinator.current.reset(); setPhaseSecondsLeft(20); setTimeout(() => startCountdownAndShoot(), 500); return;
      }
      capturedTakesRef.current = takes; setCapturedTakes(takes);
      liveTakesRef.current = liveTakesRef.current.slice(0, needed); setLiveTakes(liveTakesRef.current);
      stopCamera(); setFlowNotice('');
      await renderStripWith({ takes }); setStep('styling');
      setPhaseSecondsLeft(boothSettings.stylingDuration || 120);
    } finally { if (generation === captureCoordinator.current.version) finishingCaptureRef.current = false; }
  };

  // Render High-DPI Strip Canvas with explicit param overrides to avoid stale React closures
  const renderStripWith = async (params?: {
    takes?: string[];
    layout?: BoothLayout;
    style?: BoothStyleId;
    filter?: string;
    caption?: string;
  }) => {
    const request = ++stripRenderRequestRef.current;
    const activeLayout = params?.layout ?? layoutId;
    const activeStyle = params?.style ?? styleId;
    const activeFilter = params?.filter ?? filterType;
    const activeCaption = params?.caption ?? customCaption;
    const activeTakes = params?.takes ?? (capturedTakesRef.current.length > 0 ? capturedTakesRef.current : capturedTakes);

    const photos = activeTakes.length > 0 ? activeTakes : ['/photos/studio/portrait.jpg?v=20261217'];

    try {
      const layoutDef = getBoothLayout(activeLayout);
      const hasRealTakes = activeTakes.length > 0;
      const filledPhotos = hasRealTakes
        ? activeTakes.slice(0, layoutDef.shots)
        : Array.from({ length: layoutDef.shots }, (_, i) => photos[i % photos.length]);

      // 1. Instant 2D Canvas Strip Render (< 40ms)
      const result = await renderPhotoStrip({
        shots: filledPhotos,
        layout: activeLayout,
        style: activeStyle,
        filter: activeFilter,
        title: activeCaption,
        preview: true,
        repeatSamples: !hasRealTakes,
      });

      if (request !== stripRenderRequestRef.current) return;
      setFinalStripUrl(result.dataUrl);

      // Motion and full-size files are encoded once, only after Finish.

    } catch (err) {
      console.warn('Could not render strip:', err);
    }
  };

  const renderStrip = (photos: string[]) => renderStripWith({ takes: photos });

  // Finalize Session & Create QR
  const finalizeAndGenerateQR = async () => {
    if (designPreviewRef.current) {
      await showAlert(language === 'id' ? 'Pratinjau desain saja. Tidak ada sesi, unggahan, atau cetakan yang dibuat.' : 'Design preview only. No session, upload or print is created.');
      return;
    }
    if (finalizingRef.current) return;
    finalizingRef.current = true;
    setFinalizing(true);
    setFinalizeProgress(10);
    setFinalizeStepNum(1);
    setFinalizeStepTitle('Menyiapkan foto');
    setFinalizeStepDetail('Menerapkan efek tone pilihan pada strip foto...');
    setFinalizeStepBadge(filterType !== 'normal' ? `Tone: ${filterType}` : 'Original Tone');

    try {
      const activeSessionId = sessionId;
      if (!activeSessionId) throw new Error('Sesi belum tersedia. Hubungi petugas. / Session unavailable. Ask staff.');
      const takesToSave = capturedTakesRef.current.length > 0 ? capturedTakesRef.current : capturedTakes;
      if (takesToSave.length < getBoothLayout(layoutId).shots) throw new Error('Foto belum lengkap. / Photos are incomplete.');
      const photos = takesToSave;
      const layoutDef = getBoothLayout(layoutId);
      const filledPhotos = photos.slice(0, layoutDef.shots);

      const finalPrint = await renderPhotoStrip({ shots: filledPhotos, layout: layoutId, style: styleId, filter: filterType, title: customCaption });
      const stripBase64 = finalPrint.dataUrl; setFinalStripUrl(stripBase64);
      const origStripBase64 = filterType !== 'normal' && filterType !== 'none'
        ? (await renderPhotoStrip({ shots: filledPhotos, layout: layoutId, style: styleId, filter: 'normal', title: customCaption })).dataUrl : undefined;
      // Step 2: Render animated video strip (30 FPS HD)
      setFinalizeProgress(35);
      setFinalizeStepNum(2);
      setFinalizeStepTitle('Menyiapkan video');
      setFinalizeStepDetail('Menyusun kenangan bergerak. Tunggu sebentar…');
      setFinalizeStepBadge('Video photobooth');

      // Guarantee video matching active filter, layout, and style
      const isVideoMatching = false; // Encoding starts only after the final design is chosen.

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

          const stripLiveDurationMs = liveDurationSecRef.current * 1000;
          if (!isVideoMatching) {
            const vidRes = await renderAnimatedStripVideo({
              scale: Math.min(.75, 1280 / Math.max(layoutDef.width, layoutDef.height)),
              slots,
              layout: layoutId,
              style: styleId,
              filter: filterType,
              title: customCaption,
              durationMs: stripLiveDurationMs,
              loopMode,
            }, stripLiveDurationMs);
            validWebmBase64 = vidRes.dataUrl;
            setAnimatedVideoBase64(vidRes.dataUrl);
            videoRenderedFilterRef.current = filterType;
            videoRenderedLayoutRef.current = layoutId;
            videoRenderedStyleRef.current = styleId;
          }

          if (filterType !== 'normal' && filterType !== 'none') {
            if (!validOrigWebmBase64) {
              const origVidRes = await renderAnimatedStripVideo({
              scale: Math.min(.75, 1280 / Math.max(layoutDef.width, layoutDef.height)),
                slots,
                layout: layoutId,
                style: styleId,
                filter: 'normal',
                title: customCaption,
                durationMs: stripLiveDurationMs,
                loopMode,
              }, stripLiveDurationMs);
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
      const isGifMatching = false;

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
              scale: Math.min(.6, 720 / Math.max(layoutDef.width, layoutDef.height)), fps: 10,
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
              scale: Math.min(.6, 720 / Math.max(layoutDef.width, layoutDef.height)), fps: 10,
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
      setFinalizeStepTitle('Menyiapkan unduhan');
      setFinalizeStepBadge('Foto & video');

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
            if (!matchingLive?.videoBlob) throw new Error('No motion clip');
            const filteredBlob = await createFilteredVideoFromFrames(framesToFilter, filterCss, {
              durationMs: matchingLive.durationMs || liveDurationSecRef.current * 1000,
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
      setFinalizeStepDetail('Menyimpan antrean foto dan menyiapkan tautan pengambilan…');
      setFinalizeStepBadge('Menyiapkan akses / Preparing access');

      const reservedClaim = await reserveBoothClaim({ sessionId: activeSessionId, eventId: sessionEventId, eventSlug: (boothSettings as any).activeEventSlug || 'powerplay-3', mode: boothSettings.mode, layout: layoutId, style: styleId, filterType });
      if (!reservedClaim?.claimToken || !reservedClaim.claimUrl) throw new Error('QR belum siap. Coba lagi. / QR not ready. Please retry.');
      const claimToken = reservedClaim.claimToken;
      let rawClaimUrl = reservedClaim?.claimUrl || `/c/${claimToken}`;
      // Ensure absolute URL for mobile phone camera QR scanners across platforms/domains
      const vaultBase = (
        process.env.NEXT_PUBLIC_CLIENT_VAULT_URL ||
        process.env.NEXT_PUBLIC_CLAIM_BASE_URL ||
        process.env.NEXT_PUBLIC_CLIENT_CLAIM_URL ||
        (typeof window !== 'undefined' && window.location.origin.includes(':3000')
          ? window.location.origin.replace(':3000', ':3001')
          : '')
      ).replace(/\/+$/, '');
      const claimUrl = (rawClaimUrl.startsWith('http://') || rawClaimUrl.startsWith('https://'))
        ? rawClaimUrl
        : (vaultBase ? `${vaultBase}${rawClaimUrl.startsWith('/') ? '' : '/'}${rawClaimUrl}` : rawClaimUrl);
      const qrCodeData = claimUrl;

      const fastQrResult: BoothFinalizeResponse = {
        success: true,
        sessionId: activeSessionId,
        eventSlug: (boothSettings as any).activeEventSlug || 'powerplay-3',
        claimId: reservedClaim?.claimId || activeSessionId,
        claimToken,
        claimUrl,
        qrCodeData,
        expiresAt: reservedClaim?.expiresAt || new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString(),
        files: {},
        uploadStatus: 'PENDING_MEDIA',
      };

      // Set complete screen IMMEDIATELY so the guest can scan QR & grab physical print right away!
      // Asynchronously upload heavy media in background queue (resilient to weak/dropping venue Wi-Fi)
      const uploadPayload = {
        sessionId: activeSessionId,
        eventId: sessionEventId,
        eventSlug: (boothSettings as any).activeEventSlug || 'powerplay-3',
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

      const queued = await enqueueUploadJob({ sessionId: activeSessionId, claimToken, claimUrl, payload: uploadPayload });
      if (!queued) {
        await finalizeBoothSession(uploadPayload);
        fastQrResult.uploadStatus = 'COMPLETED';
      }
      setFinalizeProgress(100);
      setQrResult(fastQrResult);
      setStep('complete');
      setAutoResetSeconds(60);
      clearActiveSession(); // Session state secured

      try {
        confetti({ particleCount: 100, spread: 70, origin: { y: 0.5 } });
        boothSound.playSuccessChime();
      } catch {}


    } catch (err: any) {
      console.error('Finalize session error:', err);
      showAlert('Gagal menyelesaikan sesi: ' + (err.message || 'Terjadi kesalahan sistem.'));
    } finally {
      finalizingRef.current = false;
      setFinalizing(false);
    }
  };

  // Silent Print Action
  const handlePrintSilent = async () => {
    if (printingRef.current || !finalStripUrl) return;
    printingRef.current = true;
    setIsPrinting(true);
    setPrintToast(null);

    const copies = boothSettings.printerCopies || 1;

    try {
      // 1. Best-effort record print job in API (never block local printing if token/network hiccups)
      if (sessionId) {
        try {
          await recordPrintJob(sessionId, copies);
        } catch (recErr) {
          console.warn('Non-fatal recordPrintJob error:', recErr);
        }
      }

      const printLayoutCode =
        layoutId === '4-cut' ? 'strip_2x6' : isA5Layout(layoutId) ? 'paper_a5' : 'card_4r';

      // 2. Dispatch to hardware bridge or kiosk bridge
      const bridge = typeof window !== 'undefined' ? (window as any).kioskBridge : null;
      if (bridge?.printSilent) {
        const result = await bridge.printSilent({
          image_path: finalStripUrl,
          copies,
          printer_name: boothSettings.printerName,
          layout: printLayoutCode,
        });
        if (!result?.success || result.data?.success === false) {
          throw new Error(result?.error || result?.data?.error || 'Printer tidak tersedia.');
        }
      } else {
        const response = await fetch('http://127.0.0.1:8765/api/print/silent', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            image_path: finalStripUrl,
            copies,
            printer_name: boothSettings.printerName,
            layout: printLayoutCode,
            dry_run: false,
          }),
        });
        const result = await response.json().catch(() => ({}));
        if (!response.ok || result.success === false) {
          throw new Error(result.error || result.detail || `Gagal mencetak (HTTP ${response.status}).`);
        }
      }

      decrementPaperCount(copies);
      setPrintToast(`Permintaan cetak dikirim (${copies} lembar). Periksa hasil di printer.`);
    } catch (err: any) {
      setPrintToast(err?.message || 'Printer offline atau tidak terhubung.');
    } finally {
      printingRef.current = false;
      setIsPrinting(false);
      setTimeout(() => setPrintToast(null), 5000);
    }
  };

  const resetToIdle = () => {
    captureCoordinator.current.reset(); finishingCaptureRef.current = false;
    if (pendingLiveRef.current) cleanupLivePhotoTakes([pendingLiveRef.current]);
    pendingLiveRef.current = null; setModel2PendingTake(null); setIsCapturingShot(false); setFlowNotice('');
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
    setShowBypassModal(false);
    setInactivityWarningSecs(null);
    clearActiveSession();
  };

  return (
    <BoothTerminalGuard exitBlocked={finalizing} styleId={styleId} onStyleChange={setStyleId} onExit={resetToIdle} onPanelChange={setTerminalPanelOpen}>
    <div
      data-step={step}
      style={
        uiScale !== 1
          ? ({
              zoom: uiScale,
              height: `${(100 / uiScale).toFixed(4)}vh`,
            } as React.CSSProperties)
          : undefined
      }
      className="powerplay-booth text-[#2B2B2B] relative select-none h-screen w-full overflow-hidden flex flex-col bg-[#FAF7F0]"
    >
      
      <div className="pp-palette-bar shrink-0" aria-hidden="true" />
      {designPreviewRef.current && <div className="booth-flow-notice">DEMO · Foto contoh / Sample photos · Tidak disimpan / Not saved</div>}
      {/* Shutter Flash Animation */}
      {isFlashing && (
        <div className="fixed inset-0 z-50 bg-white pointer-events-none animate-out fade-out duration-200" />
      )}

      {/* Clean Frosted Kiosk Top Bar */}
      <header className="h-14 shrink-0 px-3 sm:px-6 flex flex-wrap items-center justify-between gap-2 border-b border-[#2B2B2B]/10 bg-white z-30">
        <PowerPlayBrandLogo
          href="/"
          compact
          badge="PHOTOBOOTH"
          subtitle={language === 'id' ? 'Jepret bareng. Simpan ceritanya.' : 'Strike a pose. Keep the story.'}
        />

        <div className="flex items-center gap-1.5 sm:gap-2 ml-auto">
          {/* Discreet Pre-Flight Hardware & Network Alert Pill (only visible when attention needed) */}
          {!designPreviewRef.current && (() => {
            const alertLabel = !isNetworkOnline
              ? (language === 'id' ? 'Internet Putus' : 'Offline')
              : bridgeCameraStatus?.is_standby_splash
                ? 'Sony Standby'
                : bridgeOnline === false && boothSettings.silentPrintEnabled
                  ? 'Bridge :8765 Off'
                  : paperRemaining <= 10
                    ? `${language === 'id' ? 'Kertas' : 'Paper'}: ${paperRemaining}`
                    : null;
            if (!alertLabel) return null;
            const isCritical = !isNetworkOnline || paperRemaining <= 5;
            return (
              <button
                type="button"
                onClick={() => setIsAdminDrawerOpen(true)}
                title={language === 'id' ? 'Status perangkat perlu perhatian — klik untuk buka panel admin' : 'Hardware attention required — open admin panel'}
                className={`hidden md:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono font-black uppercase tracking-wide border transition-colors cursor-pointer ${
                  isCritical
                    ? 'bg-red-50 text-red-700 border-red-300 hover:bg-red-100'
                    : 'bg-amber-50 text-amber-800 border-amber-300 hover:bg-amber-100'
                }`}
              >
                <span className={`w-1.5 h-1.5 rounded-full ${isCritical ? 'bg-red-500 animate-pulse' : 'bg-amber-500'}`} />
                <span>{alertLabel}</span>
              </button>
            );
          })()}
          {!designPreviewRef.current && (queueStatus.uploading > 0 || queueStatus.pending > 0 || queueStatus.failed > 0) && (
            <button
              type="button"
              onClick={() => setIsAdminDrawerOpen(true)}
              title={language === 'id' ? 'Status unggahan foto ke server — jangan tutup tab browser selama masih mengunggah' : 'Background upload status — keep this tab open while uploading'}
              className={`hidden sm:inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[10px] font-mono font-black uppercase tracking-wide border transition-colors cursor-pointer ${
                queueStatus.failed > 0 && queueStatus.uploading === 0 && queueStatus.pending === 0
                  ? 'bg-red-50 text-red-700 border-red-300 hover:bg-red-100'
                  : 'bg-indigo-50 text-indigo-800 border-indigo-300 hover:bg-indigo-100'
              }`}
            >
              <RefreshCw className={`w-3 h-3 ${queueStatus.uploading > 0 || queueStatus.pending > 0 ? 'animate-spin' : ''}`} />
              <span>
                {queueStatus.uploading > 0
                  ? `Upload ${queueStatus.activeJobProgress ?? 5}%${queueStatus.pending > 0 ? ` (+${queueStatus.pending})` : ''}`
                  : queueStatus.pending > 0
                  ? `${queueStatus.pending} Antrean Upload`
                  : `${queueStatus.failed} Gagal Upload`}
              </span>
            </button>
          )}
          <LanguageSwitcher />
          {/* Tablet / iPad Mirror UI Scale Toggle */}
          <button
            type="button"
            onClick={cycleUiScale}
            className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl border border-[#2B2B2B]/14 bg-white hover:bg-[#FAF7F0] text-[#1E2D4D] text-[11px] font-mono font-bold transition-colors cursor-pointer"
            title={language === 'id' ? 'Atur ukuran tampilan layar (cocok untuk mirror iPad/Tab)' : 'Adjust display zoom scale'}
          >
            <ZoomIn className="w-3.5 h-3.5 text-[#425D9A]" />
            <span>{Math.round(uiScale * 100)}%</span>
          </button>
          {!designPreviewRef.current && step !== 'idle' && step !== 'complete' && (
            <button
              type="button"
              onClick={() => setShowCancelDialog(true)}
              className="px-3 sm:px-3.5 py-1.5 rounded-xl border border-[#2B2B2B]/14 bg-white text-[#2B2B2B] hover:bg-red-50 hover:text-[#D12730] hover:border-red-200 text-xs font-semibold transition-colors cursor-pointer"
            >
              {language === 'id' ? 'Batalkan' : 'Cancel'}
            </button>
          )}

          {/* Audio Sound Toggle */}
          <button
            type="button"
            onClick={() => {
              const next = !isMuted;
              setIsMuted(next);
              boothSound.setMuted(next);
            }}
            className="cam-icon-button booth-header-icon p-1.5 rounded-xl border border-[#2B2B2B]/12 bg-white hover:bg-[#FAF7F0] text-[#1E2D4D] transition-colors cursor-pointer"
            title={isMuted ? 'Nyalakan Audio (Unmute)' : 'Matikan Audio (Mute)'}
            aria-label={isMuted ? 'Nyalakan Audio' : 'Matikan Audio'}
          >
            {isMuted ? <VolumeX className="w-4 h-4 text-[#D12730]" /> : <Volume2 className="w-4 h-4 text-[#425D9A]" />}
          </button>

          {/* Kiosk Fullscreen Toggle */}
          <button
            type="button"
            onClick={toggleFullscreen}
            className="cam-icon-button booth-header-icon hidden sm:grid p-1.5 rounded-xl border border-[#2B2B2B]/12 bg-white hover:bg-[#FAF7F0] text-[#1E2D4D] transition-colors cursor-pointer"
            title={isFullscreen ? 'Keluar Layar Penuh (Esc)' : 'Masuk Layar Penuh Kiosk (F11)'}
            aria-label={isFullscreen ? 'Keluar Layar Penuh' : 'Masuk Layar Penuh Kiosk'}
          >
            {isFullscreen ? <Minimize className="w-4 h-4 text-[#1E2D4D]" /> : <Maximize className="w-4 h-4 text-[#1E2D4D]" />}
          </button>

          {/* Operator Settings Button */}
          <button
            type="button"
            aria-label="Pengaturan Admin (Ctrl+Shift+A)"
            onClick={() => setIsAdminDrawerOpen(true)}
            className="cam-icon-button booth-header-icon p-1.5 rounded-xl border border-[#2B2B2B]/12 bg-white hover:bg-[#FAF7F0] text-[#1E2D4D] transition-colors cursor-pointer"
            title="Pengaturan Admin (Ctrl+Shift+A)"
          >
            <Settings className="w-4 h-4" />
          </button>
        </div>
      </header>

      {/* Clean Session Step Indicator */}
      {step !== 'idle' && step !== 'payment' && (() => {
        const stepsList = [
          { key: 'guidance', num: '01', label: language === 'id' ? 'Persiapan' : 'Prepare' },
          { key: 'capturing', num: '02', label: language === 'id' ? 'Jepret' : 'Capture' },
          { key: 'styling', num: '03', label: language === 'id' ? 'Bingkai' : 'Style' },
          { key: 'complete', num: '04', label: language === 'id' ? 'QR & Cetak' : 'QR & Print' },
        ];
        const activeStepIdx =
          step === 'guidance' ? 0
          : step === 'capturing' || step === 'review' ? 1
          : step === 'styling' ? 2
          : 3;
        return (
          <nav
            aria-label={language === 'id' ? 'Tahapan sesi foto' : 'Photo session steps'}
            className="shrink-0 bg-white/85 border-b border-[#2B2B2B]/8 px-3 sm:px-6 py-2 flex items-center justify-center gap-2 sm:gap-5 overflow-x-auto text-xs font-semibold"
          >
            {stepsList.map((st, idx) => {
              const isCurrent = idx === activeStepIdx;
              const isDone = idx < activeStepIdx;
              return (
                <div
                  key={st.key}
                  className={`flex items-center gap-1.5 shrink-0 px-3 py-1 rounded-full transition-colors ${
                    isCurrent
                      ? 'bg-[#425D9A] text-white font-bold shadow-2xs'
                      : isDone
                      ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                      : 'text-[#5C6573]'
                  }`}
                >
                  <span className="font-mono text-[10px]">{isDone ? '✓' : st.num}</span>
                  <span>{st.label}</span>
                </div>
              );
            })}
          </nav>
        );
      })()}

      {/* ======================================================== */}
      {/* 1. IDLE / ATTRACT SCREEN                                 */}
      {/* ======================================================== */}
      {flowNotice && <div className="booth-flow-notice" role="status">{flowNotice}</div>}
      {cameraError && step === 'idle' && <div role="alert" className="mx-4 mt-2 p-3 bg-red-50 text-red-800 border border-red-200 rounded-xl text-sm">{cameraError}</div>}
      {step === 'idle' && (
        <main className="booth-attract flex-1 overflow-y-auto flex items-center justify-center p-4">
          <section className="booth-ticket" aria-labelledby="booth-welcome">
            <div className="col-span-full pp-palette-bar" aria-hidden="true" />
            <div className="booth-ticket-copy">
              <button type="button" className="booth-back" onClick={() => window.dispatchEvent(new Event('booth:request-exit'))}><Lock size={14} /> {language === 'id' ? 'Keluar terminal · Petugas' : 'Exit terminal · Staff'}</button>
              <img src="/event/powerplay-logo.png" alt="PowerPlay 3.0" className="booth-event-logo" />
              <span className="pp-eyebrow"><span className="pp-spark !w-3.5 !h-3.5" aria-hidden="true" />BILIK FOTO · TEKNIK ELEKTRO UNS</span>
              <h2 id="booth-welcome">{language === 'id' ? 'Pasang gaya.' : 'Strike a pose.'}<br /><em>{language === 'id' ? 'Bikin cerita.' : 'Make a memory.'}</em></h2>
              <p>{language === 'id' ? 'Ajak teman lo, siapin pose terbaik, pilih bingkai resmi PowerPlay 3.0, dan bawa pulang kenangan satu irama, satu suara, satu warna.' : 'Bring your friends, find your best pose, pick official PowerPlay 3.0 frames, and take your memories home.'}</p>
              <button type="button" onClick={handleStartSession} className="pp-primary"><Camera size={20} /><span>{language === 'id' ? 'Yuk, mulai foto!' : 'Let’s take a photo!'}</span><ArrowRight size={19} /></button>
              <div className="booth-welcome-links"><Link href="/ui">{language === 'id' ? 'Lihat bingkai' : 'Explore frames'}</Link><Link href="/c">{language === 'id' ? 'Klaim QR' : 'Claim QR'}</Link><Link href="/help">{language === 'id' ? 'Panduan' : 'How it works'}</Link><Link href="/terms">{language === 'id' ? 'Ketentuan' : 'Terms'}</Link></div>
              <p className="booth-key-hint">{language === 'id' ? 'Sentuh tombol atau tekan Spasi untuk mulai.' : 'Tap the button or press Space to start.'}</p>
            </div>
            <div className={`booth-ticket-art ${idlePreviewMode !== 'sample' ? 'has-live-preview' : ''}`}>
              <img src="/event/bunga.png" alt="" aria-hidden="true" className="absolute top-3.5 left-3.5 w-10 h-auto opacity-85 pointer-events-none" />
              <img src="/event/confetti-1.png" alt="" aria-hidden="true" className="absolute bottom-12 right-3.5 w-11 h-auto opacity-65 pointer-events-none" />
              <span className="booth-art-badge">POWERPLAY 3.0 · 2026</span>

              {/* Live Camera Eye-Catcher Mirror (kept mounted while idle so first frame paints with zero flash) */}
              <div
                className={`booth-live-catcher ${idlePreviewMode !== 'sample' ? 'is-live' : ''}`}
                role="button"
                tabIndex={idlePreviewMode !== 'sample' ? 0 : -1}
                aria-hidden={idlePreviewMode === 'sample'}
                onClick={() => {
                  if (idlePreviewMode !== 'sample') void handleStartSession();
                }}
                onKeyDown={(e) => {
                  if (idlePreviewMode !== 'sample' && (e.key === 'Enter' || e.key === ' ')) {
                    e.preventDefault();
                    void handleStartSession();
                  }
                }}
                aria-label={language === 'id' ? 'Live preview kamera — klik untuk mulai sesi foto' : 'Live camera preview — click to start photo session'}
              >
                <div className="booth-live-viewport">
                  <canvas
                    ref={idleCanvasRef}
                    className={`booth-live-media ${mirrorPreview ? 'is-mirrored' : ''} ${idlePreviewMode === 'bridge' ? '' : 'hidden'}`}
                  />
                  <video
                    ref={idleVideoRef}
                    autoPlay
                    playsInline
                    muted
                    className={`booth-live-media ${mirrorPreview ? 'is-mirrored' : ''} ${idlePreviewMode === 'webcam' ? '' : 'hidden'}`}
                  />
                  <div className="booth-live-corners" aria-hidden="true">
                    <span /><span /><span /><span />
                  </div>
                  <div className="booth-live-badge">
                    <span className="booth-live-dot" aria-hidden="true" />
                    <span>LIVE</span>
                    {idlePreviewLabel && <span className="booth-live-model">· {idlePreviewLabel}</span>}
                  </div>
                  <div className="booth-live-prompt">
                    <Sparkles size={12} />
                    <span>{language === 'id' ? 'Coba gaya di sini! Sentuh untuk mulai' : 'Try a pose! Tap to start'}</span>
                  </div>
                </div>
                <div className="booth-live-footer">
                  <div className="booth-live-footer-copy">
                    <strong>{language === 'id' ? 'KAMERA AKTIF · POWERPLAY 3.0' : 'CAMERA LIVE · POWERPLAY 3.0'}</strong>
                    <span>{language === 'id' ? 'Cek gayamu dulu bareng teman!' : 'Check your pose with friends!'}</span>
                  </div>
                  <span className="booth-live-cta-chip">
                    <Camera size={13} />
                    <span>{language === 'id' ? 'Mulai' : 'Start'}</span>
                  </span>
                </div>
              </div>

              {/* Fallback Static Sample Strip (shown seamlessly when camera/bridge is offline or paused) */}
              {idlePreviewMode === 'sample' && (
                <div className="booth-sample-strip">
                  <img src="/photos/studio/friends.jpg?v=20261217" alt="" />
                  <img src="/photos/studio/gathering.jpg?v=20261217" alt="" />
                  <span>POWERPLAY 3.0<br />ELEKTRO UNS 2026</span>
                </div>
              )}

              <div className="booth-art-meta-row">
                <span className="booth-art-caption">{language === 'id' ? 'Satu Irama · Satu Suara · Satu Warna' : 'One Rhythm · One Voice · One Color'}</span>
                {!designPreviewRef.current && (idlePreviewMode !== 'sample' || !idleLivePreviewEnabled || idleCameraNeedsClick) && (
                  <button
                    type="button"
                    className="booth-art-live-toggle"
                    onClick={(e) => {
                      e.stopPropagation();
                      if (idleCameraNeedsClick && idleLivePreviewEnabled) {
                        enableIdleWebcamOnClick();
                      } else {
                        toggleIdleLivePreview();
                      }
                    }}
                    title={
                      idlePreviewMode !== 'sample'
                        ? (language === 'id' ? 'Ganti ke tampilan contoh bingkai' : 'Switch to sample strip view')
                        : (language === 'id' ? 'Aktifkan live preview kamera' : 'Enable live camera preview')
                    }
                  >
                    {idlePreviewMode !== 'sample'
                      ? (language === 'id' ? 'Sampel' : 'Sample')
                      : (language === 'id' ? 'Live Kamera' : 'Live Cam')}
                  </button>
                )}
              </div>
            </div>
            <ol className="booth-ticket-steps"><li><b>01</b>{language === 'id' ? 'Cek kamera & berpose' : 'Check camera & pose'}</li><li><b>02</b>{language === 'id' ? 'Pilih bingkai & warna' : 'Choose frame & filter'}</li><li><b>03</b>{language === 'id' ? 'Pindai QR & IG Story' : 'Scan QR & IG Story'}</li></ol>
          </section>
        </main>
      )}

      {/* ======================================================== */}
      {/* 1b. PAYMENT SCREEN (QRIS / DIGITAL PAYMENT FROM .ENV)    */}
      {/* ======================================================== */}
      {step === 'payment' && (
        <main className="booth-payment flex-1 w-full min-h-0 overflow-hidden flex flex-col items-center justify-center p-2.5 sm:p-4 animate-in fade-in duration-200">
          {paymentStatus === 'PAID' ? (
            <div className="max-w-2xl w-full bg-white rounded-3xl border border-[#2B2B2B]/12 overflow-hidden shadow-[0_18px_44px_-18px_rgba(24,34,52,0.18)] text-center animate-in zoom-in-95 duration-200">
              <div className="pp-gigi-balang pp-gigi-balang-sm" aria-hidden="true" />
              <div className="p-7 sm:p-10 flex flex-col items-center">
                <div className="w-20 h-20 rounded-full bg-emerald-100 border-2 border-emerald-600 flex items-center justify-center text-emerald-600 mb-5 shadow-sm">
                  <CheckCircle2 className="w-11 h-11" />
                </div>
                <span className="inline-flex items-center gap-1.5 px-3.5 py-1 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-800 text-xs font-mono font-black uppercase tracking-wider mb-3">
                  <Sparkles className="w-3.5 h-3.5" />
                  <span>{language === 'id' ? 'Pembayaran Lunas' : 'Payment Confirmed'}</span>
                </span>
                <h2 className="text-3xl sm:text-4xl font-black text-[#1E2D4D] tracking-tight">
                  {language === 'id' ? 'Pembayaran Berhasil!' : 'Payment Successful!'}
                </h2>
                <p className="text-sm sm:text-base text-[#5C6573] mt-3 max-w-md leading-relaxed">
                  {language === 'id'
                    ? 'Silakan atur posisi dan siapkan gaya terbaikmu di depan kamera. Tekan tombol di bawah kalau sudah siap mulai foto!'
                    : 'Get into position in front of the camera and tap the button below whenever you are ready to start!'}
                </p>

                <button
                  type="button"
                  onClick={handleEnterBoothAfterPaid}
                  className="mt-8 w-full max-w-md py-5 px-7 rounded-2xl border-2 border-[#5b1c39] bg-[#84254f] hover:bg-[#6c1d40] active:scale-[0.99] text-[#fff8dd] text-base sm:text-lg font-black uppercase tracking-wider shadow-[0_10px_24px_-8px_rgba(132,37,79,0.55)] transition-all flex items-center justify-center gap-3 cursor-pointer"
                >
                  <Camera className="w-6 h-6" />
                  <span>{language === 'id' ? 'Mulai Sesi Foto' : 'Start Photo Session'}</span>
                  <ArrowRight className="w-5 h-5" />
                </button>
              </div>
            </div>
          ) : paymentStage === 'CONFIRMATION' ? (
            <div className="max-w-2xl w-full bg-white rounded-3xl border border-[#2B2B2B]/10 p-6 sm:p-9 shadow-[0_14px_34px_-20px_rgba(24,34,52,0.14)] flex flex-col text-[#1E2D4D] text-left">
              <div className="flex items-center justify-between mb-4">
                <span className="font-mono text-[11px] font-black uppercase text-[#1E2D4D] tracking-wider bg-[#FFD100] border border-[#2B2B2B]/12 px-3.5 py-1 rounded-full shadow-2xs">
                  {language === 'id' ? 'Sebelum mulai' : 'Before you begin'}
                </span>
                <span className="text-xs font-mono font-black text-gray-500">
                  POWERPLAY 3.0
                </span>
              </div>

              <h2 className="text-2xl font-black tracking-tight text-[#1E2D4D]">
                {language === 'id' ? 'Siap berfoto?' : 'Ready for your photos?'}
              </h2>
              <p className="text-xs text-gray-600 mt-1 mb-5">
                {paymentConfig?.channel === 'snap'
                  ? (language === 'id' ? 'Cek rincian sesi, lalu lanjutkan pembayaran digital.' : 'Check your session details, then continue to payment.')
                  : (language === 'id' ? 'Cek rincian sesi, lalu lanjutkan pembayaran dengan QRIS.' : 'Check your session details, then continue to QRIS payment.')}
              </p>

              {paymentError && (
                <div className="mb-4 p-3.5 rounded-xl bg-red-50 border-2 border-red-500 text-red-700 text-xs font-bold flex items-center gap-2">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{paymentError}</span>
                </div>
              )}

              {/* Detail Paket Sesi */}
              <div className="p-4 rounded-2xl bg-[#F8FAFC] border border-[#2B2B2B]/12 mb-4 space-y-2.5">
                <div className="flex items-center justify-between pb-2 border-b border-[#2B2B2B]/15">
                  <div>
                    <h4 className="font-black text-sm text-[#1E2D4D]">{language === 'id' ? 'Sesi foto Powerplay' : 'Powerplay photo session'}</h4>
                    <span className="text-[11px] font-bold text-gray-500">
                      {boothSettings.mode === 'MODEL_2' ? (language === 'id' ? 'Cek tiap pose sebelum lanjut' : 'Review each pose as you go') : (language === 'id' ? 'Pose berurutan sesuai format pilihan' : 'Automatic poses for your selected layout')}
                    </span>
                  </div>
                  <span className="px-2.5 py-1 rounded-lg bg-[#FFD100] border border-[#2B2B2B]/14 text-xs font-black text-[#1E2D4D]">
                    Rp {(boothSettings.price || 25000).toLocaleString('id-ID')}
                  </span>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 pt-1 text-xs font-bold text-[#1E2D4D]/80">
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{language === 'id' ? 'Cetak dibantu petugas' : 'Ask staff for printing'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{language === 'id' ? 'Unduh foto lewat QR' : 'Download photos using QR'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{language === 'id' ? 'Foto dan animasi' : 'Photos and animation'}</span>
                  </div>
                  <div className="flex items-center gap-2">
                    <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    <span>{language === 'id' ? 'Bingkai dan filter pilihan' : 'Your choice of frames and filters'}</span>
                  </div>
                </div>
              </div>

              <div className="mb-6 flex items-center justify-between gap-4 border-t border-[#2B2B2B]/20 pt-5">
                <div>
                  <p className="font-semibold">{language === 'id' ? 'Total sesi' : 'Session total'}</p>
                  <div className="mt-1.5 flex flex-wrap items-center gap-2 text-sm text-slate-600">
                    <span className="inline-flex items-center px-2 py-1 rounded-md bg-white border border-[#2B2B2B]/15 shadow-2xs">
                      <img src="/brand/qris-logo.svg" alt="QRIS" className="h-4 w-auto object-contain" />
                    </span>
                    <span>
                      {paymentConfig?.channel === 'snap'
                        ? (language === 'id' ? 'Pembayaran digital (QRIS / e-Wallet / VA)' : 'Digital payment (QRIS / e-Wallet / VA)')
                        : (language === 'id' ? 'Pembayaran melalui QRIS' : 'Pay using QRIS')}
                    </span>
                  </div>
                </div>
                <strong className="text-2xl">Rp {(boothSettings.price || 25000).toLocaleString('id-ID')}</strong>
              </div>

              {/* Action Buttons */}
              <div className="space-y-2.5">
                <button
                  type="button"
                  onClick={handleProceedToQris}
                  disabled={isGeneratingPayment}
                  className="w-full py-4 px-6 rounded-xl bg-[#D12730] hover:bg-[#9d1b30] text-sm font-bold text-[#FFFDF8] shadow-[0_8px_20px_-10px_rgba(184,33,58,0.5)] transition-all flex items-center justify-center gap-2.5 cursor-pointer disabled:opacity-50"
                >
                  {isGeneratingPayment ? (
                    <>
                      <ButtonLoader className="text-[#F4BE2A]" />
                      <span>{language === 'id' ? 'Menyiapkan pembayaran…' : 'Preparing payment…'}</span>
                    </>
                  ) : (
                    <>
                      <span>{language === 'id' ? 'Lanjut bayar' : 'Continue to payment'}</span>
                      <ArrowRight className="w-4 h-4" />
                    </>
                  )}
                </button>

                <button
                  type="button"
                  onClick={handleCancelPayment}
                  className="w-full py-2.5 px-4 rounded-xl border-2 border-gray-300 hover:border-gray-400 bg-white text-xs font-bold text-gray-600 hover:text-gray-900 transition-colors text-center cursor-pointer"
                >
                  {language === 'id' ? 'Kembali' : 'Back'}
                </button>

                <button
                  type="button"
                  onClick={() => {
                    setBypassError(null);
                    setBypassPin('');
                    setShowBypassModal(true);
                  }}
                  className="w-full pt-1.5 text-[11px] font-bold text-[#5C6573]/80 hover:text-[#1E2D4D] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Lock className="w-3 h-3" />
                  <span>{language === 'id' ? 'Panitia: Bayar Tunai / Voucher (PIN)' : 'Staff: Cash / Voucher Bypass (PIN)'}</span>
                </button>
              </div>
            </div>
          ) : (() => {
            const isMidtransOrder = paymentOrder?.gateway === 'MIDTRANS' || paymentOrder?.provider?.startsWith('MIDTRANS');
            const isSnapOrder = isMidtransOrder && paymentOrder?.channel === 'snap';
            const isSandboxOrder = paymentOrder?.environment === 'sandbox';
            const qrImageSrc = isMidtransOrder && paymentOrder?.paymentUrl && !qrImgError
              ? paymentOrder.paymentUrl
              : paymentQrDataUrl;

            return (
              <div className="max-w-md w-full max-h-full bg-white rounded-3xl border border-[#2B2B2B]/10 p-5 sm:p-6 shadow-[0_14px_34px_-20px_rgba(24,34,52,0.14)] flex flex-col items-center text-[#1E2D4D] text-center">
                <div className="flex items-center gap-2 mb-2">
                  <span className="font-mono text-[11px] font-black uppercase text-[#1E2D4D] tracking-wider bg-[#FFD100] border border-[#2B2B2B]/12 px-3.5 py-1 rounded-full shadow-2xs">
                    {language === 'id' ? 'Pembayaran sesi foto' : 'Session payment'}
                  </span>
                  {isSandboxOrder && (
                    <span className="font-mono text-[10px] font-black uppercase text-amber-800 bg-amber-100 border border-amber-400 px-2.5 py-0.5 rounded-full">
                      Sandbox
                    </span>
                  )}
                </div>

                <h3 className="text-xl sm:text-2xl font-black tracking-tight">
                  {isSnapOrder
                    ? (language === 'id' ? 'Selesaikan Pembayaran' : 'Complete Payment')
                    : (language === 'id' ? 'Pindai QRIS untuk Mulai' : 'Scan QRIS to Start')}
                </h3>
                <p className="text-xs text-gray-600 mt-0.5 max-w-xs">
                  {isSnapOrder
                    ? (language === 'id' ? 'Klik tombol di bawah untuk membuka halaman pembayaran digital.' : 'Click the button below to open the payment popup.')
                    : (language === 'id' ? 'Gunakan m-Banking atau e-Wallet apa pun untuk menyelesaikan pembayaran sesi foto.' : 'Use any mobile banking or e-wallet app to complete your session payment.')}
                </p>

                {/* Total Amount Badge */}
                <div className="my-2.5 px-5 py-2 rounded-2xl bg-[#FAF7F0] border border-[#2B2B2B]/12 flex items-center gap-2 shadow-2xs">
                  <span className="text-xs font-bold text-gray-600">Total Tarif:</span>
                  <span className="text-xl sm:text-2xl font-black text-[#1E2D4D]">
                    Rp {(paymentOrder?.amount || boothSettings.price || 25000).toLocaleString('id-ID')}
                  </span>
                </div>

                {isSnapOrder ? (
                  <div className="w-full p-5 bg-[#F8FAFC] rounded-2xl border border-[#2B2B2B]/12 shadow-sm my-2 space-y-3 relative">
                    <div className="flex items-center justify-center gap-3">
                      <CreditCard className="w-8 h-8 text-[#1E2D4D]" />
                      <span className="h-5 w-px bg-[#2B2B2B]/15" aria-hidden="true" />
                      <img src="/brand/qris-logo.svg" alt="QRIS" className="h-6 w-auto object-contain" />
                    </div>
                    <p className="text-xs font-bold text-gray-700">
                      Order ID: <span className="font-mono text-[#1E2D4D]">{paymentOrder?.orderId}</span>
                    </p>
                    <button
                      type="button"
                      disabled={!snapReady || !paymentOrder?.snapToken || paymentStatus === 'EXPIRED'}
                      onClick={() => {
                        if (!window.snap || !paymentOrder?.snapToken) return;
                        window.snap.pay(paymentOrder.snapToken, {
                          onSuccess: () => {
                            if (paymentOrder?.orderId && sessionId) {
                              checkPaymentStatus(paymentOrder.orderId, sessionId).then((r) => {
                                if (r.status === 'PAID') handleProceedAfterPayment();
                              }).catch(() => {});
                            }
                          },
                          onPending: () => {},
                          onError: () => setPaymentError('Pembayaran belum berhasil. Silakan coba lagi.'),
                          onClose: () => {},
                        });
                      }}
                      className="w-full py-3.5 px-5 rounded-xl border border-[#2B2B2B]/12 bg-[#FFD100] hover:bg-[#F2C600] text-xs font-black uppercase tracking-wider text-[#1E2D4D] shadow-xs disabled:opacity-50 cursor-pointer"
                    >
                      {snapReady ? 'Buka Popup Pembayaran' : 'Menyiapkan Halaman Pembayaran…'}
                    </button>
                    {paymentOrder?.paymentUrl && (
                      <a
                        href={paymentOrder.paymentUrl}
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center justify-center gap-1.5 text-xs font-bold text-[#5076AE] hover:underline"
                      >
                        <span>Atau buka halaman bayar di tab baru</span>
                        <ExternalLink className="w-3.5 h-3.5" />
                      </a>
                    )}
                  </div>
                ) : (
                  <div className="bg-white rounded-2xl border border-[#2B2B2B]/15 shadow-sm my-1.5 overflow-hidden relative flex flex-col items-center">
                    <div className="w-full h-1.5 bg-[#D12730]" aria-hidden="true" />
                    <div className="w-full px-4 pt-2.5 pb-2 border-b border-[#2B2B2B]/10 flex items-center justify-between gap-3">
                      <img
                        src="/brand/qris-logo.svg"
                        alt="QRIS"
                        className="h-5 sm:h-6 w-auto object-contain shrink-0"
                      />
                      <span className="text-[8.5px] leading-tight font-bold text-slate-500 text-right">
                        QR Code Standar<br />Pembayaran Nasional
                      </span>
                    </div>
                    <div className="p-2.5 sm:p-3">
                      {qrImageSrc ? (
                        <img
                          src={qrImageSrc}
                          alt="QRIS Pembayaran Sesi Foto"
                          onError={() => setQrImgError(true)}
                          className="w-44 h-44 sm:w-52 sm:h-52 object-contain rounded-lg bg-white"
                        />
                      ) : (
                        <div className="w-44 h-44 sm:w-52 sm:h-52 flex flex-col items-center justify-center bg-[#FAF4E6] rounded-lg">
                          <StudioLoader variant="section" compact label={language === 'id' ? 'Membuat kode QRIS…' : 'Generating QRIS…'} className="py-4" />
                        </div>
                      )}
                    </div>
                  </div>
                )}

                {/* Supported Banks / Apps */}
                {!isSnapOrder && (
                  <div className="text-[10px] font-bold text-gray-500 uppercase tracking-wider mt-1">
                    Gunakan aplikasi bank atau dompet digital yang mendukung QRIS
                  </div>
                )}

                {/* Sandbox Simulator Notice */}
                {isSandboxOrder && (
                  <div className="mt-3 w-full p-3 rounded-xl bg-amber-50 border border-amber-300 text-left text-[11px] text-amber-900 space-y-1.5">
                    <div className="flex items-center justify-between gap-2 font-bold">
                      <span>Mode Pengujian (Sandbox)</span>
                      <a
                        href={
                          isMidtransOrder
                            ? isSnapOrder
                              ? 'https://simulator.sandbox.midtrans.com/'
                              : 'https://simulator.sandbox.midtrans.com/v2/qris/index'
                            : 'https://sandbox.doku.com/qris-simulator/'
                        }
                        target="_blank"
                        rel="noreferrer"
                        className="inline-flex items-center gap-1 underline text-[#1E2D4D]"
                      >
                        <span>Buka Simulator</span>
                        <ExternalLink className="w-3 h-3" />
                      </a>
                    </div>
                    {((isMidtransOrder && !isSnapOrder && paymentOrder?.paymentUrl) || (!isMidtransOrder && paymentOrder?.qrContent)) && (
                      <button
                        type="button"
                        onClick={() => {
                          const textToCopy = isMidtransOrder ? paymentOrder!.paymentUrl! : paymentOrder!.qrContent!;
                          navigator.clipboard?.writeText(textToCopy).then(() => {
                            setCopiedQrUrl(true);
                            setTimeout(() => setCopiedQrUrl(false), 2500);
                          }).catch(() => {});
                        }}
                        className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white border border-amber-400 text-[#1E2D4D] font-bold text-[10px] hover:bg-amber-100 cursor-pointer"
                      >
                        {copiedQrUrl ? <Check className="w-3 h-3 text-emerald-600" /> : <Copy className="w-3 h-3" />}
                        <span>
                          {copiedQrUrl
                            ? 'Tersalin!'
                            : isMidtransOrder
                              ? 'Salin URL QR Simulator'
                              : 'Salin String QRIS'}
                        </span>
                      </button>
                    )}
                  </div>
                )}

                {/* Live Polling Status & Timer */}
                <div className="mt-2.5 flex items-center justify-between w-full text-xs font-mono font-bold px-2 text-gray-600">
                  <span className="flex items-center gap-1.5 text-[#5076AE]">
                    <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                    <span>{paymentStatus === 'EXPIRED' ? (language === 'id' ? 'Waktu QR habis' : 'QR expired') : (language === 'id' ? 'Menunggu pembayaran' : 'Waiting for payment')}</span>
                  </span>
                  <span>
                    {Math.floor(paymentTimeLeft / 60)}:{(paymentTimeLeft % 60).toString().padStart(2, '0')}
                  </span>
                </div>

                {paymentStatus === 'EXPIRED' && <p role="status" className="mt-4 text-sm">{language === 'id' ? 'Sudah membayar? Periksa status sebelum membuat sesi baru.' : 'Already paid? Check the status before starting a new session.'}</p>}
                {/* Actions */}
                <div className="w-full mt-3 space-y-2">
                  <button
                    type="button"
                    onClick={async () => {
                      if (!paymentOrder?.orderId || !sessionId) return;
                      try {
                        const status = await checkPaymentStatus(paymentOrder.orderId, sessionId);
                        if (status.status === 'PAID') handleProceedAfterPayment();
                        else setPaymentError(language === 'id' ? 'Pembayaran belum terkonfirmasi. Selesaikan di aplikasi pembayaran atau simulator.' : 'Payment is not confirmed yet.');
                      } catch {
                        setPaymentError(language === 'id' ? 'Status belum dapat diperiksa. Coba lagi.' : 'Status unavailable. Try again.');
                      }
                    }}
                    className={`w-full rounded-xl p-3 text-xs font-bold transition-colors cursor-pointer ${
                      paymentStatus === 'EXPIRED'
                        ? 'bg-[#1E2D4D] text-white'
                        : 'bg-[#F8FAFC] hover:bg-gray-100 text-[#1E2D4D] border border-[#2B2B2B]/20'
                    }`}
                  >
                    {language === 'id' ? 'Periksa status pembayaran' : 'Check payment status'}
                  </button>
                  {paymentError && <p role="alert" className="text-xs font-bold text-red-700">{paymentError}</p>}
                  <div className="grid grid-cols-2 gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => {
                        setPaymentError(null);
                        setPaymentStage('CONFIRMATION');
                      }}
                      className="py-2 px-3 rounded-xl border-2 border-gray-300 hover:border-gray-400 bg-white text-xs font-bold text-gray-600 hover:text-gray-900 transition-colors cursor-pointer"
                    >
                      ← Rincian
                    </button>
                    <button
                      type="button"
                      onClick={handleCancelPayment}
                      className="py-2 px-3 rounded-xl border-2 border-gray-300 hover:border-gray-400 bg-white text-xs font-bold text-red-600 hover:bg-red-50 transition-colors cursor-pointer"
                    >
                      Batalkan Sesi
                    </button>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setBypassError(null);
                      setBypassPin('');
                      setShowBypassModal(true);
                    }}
                    className="w-full pt-1.5 text-[11px] font-bold text-[#5C6573]/80 hover:text-[#1E2D4D] inline-flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
                  >
                    <Lock className="w-3 h-3" />
                    <span>{language === 'id' ? 'Panitia: Konfirmasi Tunai / Voucher (PIN)' : 'Staff: Cash / Voucher Bypass (PIN)'}</span>
                  </button>
                </div>
              </div>
            );
          })()}
        </main>
      )}

      {/* ======================================================== */}
      {/* 2. GUIDANCE / CAMERA PRE-CHECK MODAL                     */}
      {/* ======================================================== */}
      {step === 'guidance' && (
        <main data-workspace="preparation" className="flex-1 w-full min-h-0 overflow-hidden flex flex-col items-center justify-center p-2.5 sm:p-4 animate-in fade-in duration-200">
          <div className="max-w-6xl w-full max-h-full bg-white rounded-3xl border border-[#2B2B2B]/10 overflow-hidden shadow-[0_14px_34px_-20px_rgba(24,34,52,0.14)] flex flex-col">
            <div className="pp-gigi-balang pp-gigi-balang-sm shrink-0" aria-hidden="true" />
            <div className="p-3.5 sm:p-5 grid grid-cols-1 lg:grid-cols-12 gap-4 lg:gap-5 items-stretch min-h-0 flex-1 overflow-hidden">
              {/* Left Column: Live Camera Viewfinder + External Camera Picker + Mirror Toggle */}
              <div className="lg:col-span-7 flex flex-col gap-3 min-w-0">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="inline-block font-mono text-[10px] font-black uppercase text-[#1E2D4D] tracking-wider bg-[#FFD100] border border-[#2B2B2B]/14 px-3 py-0.5 rounded-full mb-1.5">
                      {language === 'id' ? 'Langkah 1 dari 4 · Cek Kamera' : 'Step 1 of 4 · Camera Check'}
                    </span>
                    <h3 className="text-xl sm:text-2xl font-black text-[#1E2D4D] tracking-tight">
                      {language === 'id' ? 'Atur Posisi & Pilih Format' : 'Check Camera & Choose Format'}
                    </h3>
                  </div>

                  <button
                    type="button"
                    onClick={() => setMirrorPreview((v) => !v)}
                    aria-pressed={mirrorPreview}
                    className={`px-3 py-1.5 rounded-xl border border-[#2B2B2B]/12 text-[11px] font-black transition-all flex items-center gap-1.5 shadow-2xs ${
                      mirrorPreview ? 'bg-[#FFD100] text-[#1E2D4D]' : 'bg-white text-[#1E2D4D]'
                    }`}
                    title={language === 'id' ? 'Balik tampilan cermin kamera' : 'Flip mirror preview'}
                  >
                    <RotateCw className="w-3.5 h-3.5" />
                    <span>{language === 'id' ? (mirrorPreview ? 'Cermin: Aktif' : 'Cermin: Asli') : (mirrorPreview ? 'Mirror: On' : 'Mirror: Normal')}</span>
                  </button>
                </div>

                {/* Live Camera Viewfinder */}
                <div className="w-full aspect-[16/9] max-h-[44vh] bg-[#0e1722] rounded-2xl overflow-hidden relative border border-[#2B2B2B]/12 shadow-inner flex items-center justify-center">
                  <video
                    ref={attachVideoRef}
                    onLoadedData={() => setCameraReady(true)}
                    autoPlay
                    playsInline
                    muted
                    style={{ filter: resolveFilterCss(filterType) }}
                    className={`w-full h-full object-contain ${mirrorPreview ? 'scale-x-[-1]' : ''}`}
                  />
                  {/* Subtle Corner L-brackets instead of heavy oval */}
                  <div className="absolute inset-4 pointer-events-none" aria-hidden="true">
                    <div className="absolute top-0 left-0 w-6 h-6 border-t-2 border-l-2 border-white/60 rounded-tl-sm" />
                    <div className="absolute top-0 right-0 w-6 h-6 border-t-2 border-r-2 border-white/60 rounded-tr-sm" />
                    <div className="absolute bottom-0 left-0 w-6 h-6 border-b-2 border-l-2 border-white/60 rounded-bl-sm" />
                    <div className="absolute bottom-0 right-0 w-6 h-6 border-b-2 border-r-2 border-white/60 rounded-br-sm" />
                  </div>
                  <div className="absolute top-2.5 left-2.5 px-2.5 py-0.5 rounded-full bg-black/65 text-white text-[10px] font-mono font-bold flex items-center gap-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-ping" />
                    <span>LIVE PREVIEW</span>
                  </div>
                  {(usingBridgeDslr || (selectedCameraId && availableCameras.length > 0)) && (
                    <div className="absolute top-2.5 right-2.5 max-w-[60%] truncate px-2.5 py-0.5 rounded-full bg-black/65 text-[#FFD100] text-[10px] font-mono font-bold">
                      {usingBridgeDslr || selectedCameraId === BRIDGE_DSLR_CAMERA_ID
                        ? `${bridgeCameraStatus?.model || 'Canon EOS DSLR'} · Shutter Fisik`
                        : availableCameras.find((c) => c.deviceId === selectedCameraId)?.label || 'Kamera Aktif'}
                    </div>
                  )}
                  {cameraError && (
                    <div className="absolute inset-0 bg-gray-950/90 flex flex-col items-center justify-center p-4 text-center text-white z-20">
                      <p className="text-xs font-bold mb-2 max-w-sm">{cameraError}</p>
                      <button
                        type="button"
                        onClick={() => void startCamera(undefined, true)}
                        className="px-3.5 py-2 rounded-xl bg-[#FFD100] text-[#1E2D4D] text-xs font-black flex items-center gap-1.5 border border-[#2B2B2B]/14"
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>{language === 'id' ? 'Coba Lagi' : 'Retry'}</span>
                      </button>
                    </div>
                  )}
                </div>

                {/* Camera Source Picker & Sony / External USB Bridge Status */}
                <div className="w-full flex flex-col gap-2">
                  <div className="flex flex-wrap items-center gap-2 bg-[#EEF5FD] border border-[#2B2B2B]/25 rounded-xl px-3 py-2">
                    <div className="flex items-center gap-1.5 text-[11px] font-black text-[#1E2D4D] shrink-0">
                      <Camera className="w-3.5 h-3.5 text-[#1E2D4D]" />
                      <span>{language === 'id' ? 'Kamera:' : 'Camera:'}</span>
                    </div>
                    <select
                      aria-label={language === 'id' ? 'Pilih sumber kamera' : 'Select camera source'}
                      value={usingBridgeDslr ? BRIDGE_DSLR_CAMERA_ID : selectedCameraId}
                      onChange={(e) => handleSelectBrowserCamera(e.target.value)}
                      disabled={availableCameras.length === 0 && !(bridgeCameraStatus?.connected && bridgeCameraStatus?.supports_hardware_shutter)}
                      className="flex-1 min-w-[160px] text-xs font-bold text-[#1E2D4D] bg-white border border-[#2B2B2B]/30 rounded-lg px-2.5 py-1.5 focus:outline-none focus:ring-2 focus:ring-[#233958]/30 disabled:opacity-60"
                    >
                      {bridgeCameraStatus?.connected && bridgeCameraStatus?.supports_hardware_shutter && (
                        <option value={BRIDGE_DSLR_CAMERA_ID}>
                          {bridgeCameraStatus.model || 'Canon EOS DSLR (digiCamControl)'}
                          {bridgeCameraStatus.live_view_active
                            ? ' ★ DSLR Live View + Shutter Fisik'
                            : ' ★ DSLR Shutter Fisik (Aktifkan Webserver :5513)'}
                        </option>
                      )}
                      {availableCameras.length === 0 && !(bridgeCameraStatus?.connected && bridgeCameraStatus?.supports_hardware_shutter) ? (
                        <option value="">{language === 'id' ? 'Mendeteksi kamera...' : 'Detecting cameras...'}</option>
                      ) : (
                        availableCameras.map((cam) => (
                          <option key={cam.deviceId || cam.label} value={cam.deviceId}>
                            {cam.label}
                            {cam.isSony ? ' ★ Sony Eksternal' : cam.isExternal ? ' ★ Eksternal' : ''}
                          </option>
                        ))
                      )}
                    </select>
                    <button
                      type="button"
                      onClick={() => void handleRefreshCameras()}
                      disabled={refreshingCamera}
                      title={language === 'id' ? 'Deteksi ulang kamera DSLR & refresh pratinjau' : 'Re-detect DSLR & refresh preview'}
                      className="px-2.5 py-1.5 rounded-lg bg-white hover:bg-[#FFD100] border border-[#2B2B2B]/30 text-[#1E2D4D] text-[11px] font-bold flex items-center gap-1 transition-colors shrink-0 disabled:opacity-60"
                    >
                      <RefreshCw className={`w-3 h-3 ${refreshingCamera ? 'animate-spin' : ''}`} />
                      <span>Refresh</span>
                    </button>
                  </div>

                  {bridgeCameraStatus?.usb_detected && (
                    <div
                      className={`rounded-xl border px-3 py-2 text-[11px] leading-relaxed ${
                        bridgeCameraStatus.is_standby_splash ||
                        bridgeCameraStatus.usb_mode === 'MASS_STORAGE' ||
                        (bridgeCameraStatus.supports_hardware_shutter && !bridgeCameraStatus.live_view_active)
                          ? 'bg-amber-50 border-amber-300 text-amber-900'
                          : 'bg-emerald-50 border-emerald-200 text-emerald-900'
                      }`}
                    >
                      <p className="font-black">
                        {bridgeCameraStatus.is_standby_splash
                          ? `${bridgeCameraStatus.model || 'Kamera Sony'} terhubung, namun tampilan masih Standby (Imaging Edge).`
                          : bridgeCameraStatus.usb_mode === 'MASS_STORAGE'
                          ? `${bridgeCameraStatus.model || 'Kamera Sony'} terbaca dalam mode Mass Storage.`
                          : bridgeCameraStatus.supports_hardware_shutter && bridgeCameraStatus.live_view_active
                          ? `${bridgeCameraStatus.model || 'Canon EOS DSLR'} terhubung · Live View & Shutter Fisik DSLR Aktif`
                          : bridgeCameraStatus.supports_hardware_shutter && !bridgeCameraStatus.live_view_active
                          ? `${bridgeCameraStatus.model || 'Canon EOS DSLR'} terhubung untuk Shutter Fisik, namun Live View Webserver (:5513) belum aktif.`
                          : `${bridgeCameraStatus.model || 'Kamera Eksternal'} terhubung (${bridgeCameraStatus.usb_mode || 'Siap'})`}
                      </p>
                      {(bridgeCameraStatus.is_standby_splash ||
                        bridgeCameraStatus.usb_mode === 'MASS_STORAGE' ||
                        (bridgeCameraStatus.supports_hardware_shutter && !bridgeCameraStatus.live_view_active)) && (
                        <p className="mt-0.5 text-[10px]">
                          {bridgeCameraStatus.hint ||
                            'Buka digiCamControl -> File -> Settings -> Webserver -> centang Use webserver -> restart digiCamControl, lalu klik Refresh.'}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              </div>

              {/* Right Column: Layout Selection + Quick Tips + Launch Button */}
              <div className="lg:col-span-5 flex flex-col justify-between gap-4 min-w-0">
                <fieldset className="booth-layout-select">
                  <legend>{language === 'id' ? '01 · Pilih format foto' : '01 · Choose photo format'}</legend>
                  <div className="booth-layout-choices" data-count={allowedBoothLayouts.length}>
                    {allowedBoothLayouts.map((layout) => (
                      <button
                        type="button"
                        key={layout.id}
                        aria-pressed={layoutId === layout.id}
                        onClick={() => setLayoutId(layout.id)}
                      >
                        <BoothStylePreview styleId={styleId} layout={layout.id} title="PowerPlay 3.0" />
                        <span>{layout.name}</span>
                        <small>{layout.shots} {language === 'id' ? 'foto' : 'photos'}{layout.paperSize ? ` · ${layout.paperSize}` : ''}</small>
                      </button>
                    ))}
                  </div>
                </fieldset>

                <div className="w-full bg-[#FAF7F0] px-3 py-2 rounded-xl border border-[#2B2B2B]/15 text-[11px] text-[#1E2D4D] flex items-center justify-between gap-2">
                  <span className="font-black flex items-center gap-1.5">
                    <Sparkles className="w-3.5 h-3.5 text-[#D12730] shrink-0" />
                    <span>{getBoothLayout(layoutId).shots} {language === 'id' ? 'slot foto A5' : 'A5 photo slots'}</span>
                  </span>
                  <span className="text-[#48625a] font-semibold">
                    {language === 'id' ? 'Timer otomatis · 52 bingkai · QR & Cetak' : 'Auto timer · 52 frames · QR & Print'}
                  </span>
                </div>

                <button
                  type="button"
                  onClick={handleProceedToCapture}
                  disabled={!cameraReady || !!cameraError}
                  className="w-full py-3.5 px-5 rounded-2xl border border-[#2B2B2B]/12 bg-[#D12730] hover:bg-[#921a2e] disabled:bg-gray-400 text-white text-sm font-black uppercase tracking-wider shadow-sm transition-all flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed"
                >
                  <span>
                    {cameraReady
                      ? (language === 'id' ? 'Siap, mulai foto!' : 'Ready, start shooting!')
                      : (language === 'id' ? 'Menyiapkan kamera…' : 'Preparing camera…')}
                  </span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>
        </main>
      )}

      {/* ======================================================== */}
      {/* 3. CAPTURING / SHUTTER SCREEN (STUDIO CONSOLE)           */}
      {/* ======================================================== */}
      {step === 'capturing' && (
        <main
          data-workspace="camera"
          className="flex-1 w-full min-h-0 p-2 sm:p-3 gap-3 items-stretch justify-center overflow-hidden animate-in fade-in duration-200"
        >
          {/* Viewfinder Main Console - Edge-to-Edge Camera Mirror */}
          <div className="booth-camera-console flex-1 min-w-0 h-full relative rounded-2xl overflow-hidden border border-[#2B2B2B]/10 shadow-[0_14px_34px_-20px_rgba(24,34,52,0.14)] bg-[#111B27] flex flex-col justify-between p-3 sm:p-4">
            
            {/* Live Video Element - Fills Entire Viewfinder */}
            <video
              ref={attachVideoRef}
                onLoadedData={() => setCameraReady(true)}
              autoPlay
              playsInline
              muted
              style={{ filter: resolveFilterCss(filterType) }}
              className={`booth-camera-media ${mirrorPreview ? 'scale-x-[-1]' : ''}`}
            />

            {/* Framing Guides: Corner L-brackets & Crosshair */}
            <div aria-hidden="true" className="booth-camera-guides pointer-events-none z-10">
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
              <div className="booth-camera-overlay bg-gray-950/95 flex flex-col items-center justify-center p-6 text-center text-white z-30">
                <div className="w-12 h-12 rounded-full bg-white/10 flex items-center justify-center mb-3">
                  <Camera className="w-6 h-6 text-[#FFD100] animate-pulse" />
                </div>
                <h4 className="text-sm font-bold text-white mb-1">
                  {cameraError ? 'Kamera Belum Aktif' : 'Menghubungkan ke Kamera...'}
                </h4>
                <p className="text-[11px] text-gray-300 max-w-xs mb-4 leading-relaxed">
                  {cameraError || 'Mohon izinkan akses webcam pada browser untuk menampilkan gambar langsung.'}
                </p>
                <button
                  type="button"
                  onClick={() => void startCamera(undefined, true)}
                  className="px-4 py-2 rounded-xl border-2 border-white bg-white hover:bg-gray-100 text-[#1E2D4D] font-bold text-xs uppercase tracking-wider transition-all shadow-md flex items-center gap-1.5"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>Coba Hubungkan Kamera</span>
                </button>
              </div>
            )}

            {/* Big Animated Countdown & Live Photo Recording Overlay */}
            {countdown !== null && (
              <div className="booth-camera-overlay bg-black/40 backdrop-blur-[1px] z-30 flex flex-col items-center justify-center pointer-events-none animate-in fade-in duration-150">
                <span className="mb-3 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-red-600/90 text-white font-mono font-bold text-[11px] uppercase tracking-wider border border-white/30 shadow-md">
                  <span className="w-2 h-2 rounded-full bg-white animate-ping" />
                  <span>LIVE PHOTO · {liveDurationSec}s</span>
                </span>
                <span className="text-8xl sm:text-9xl font-black text-[#FFD100] drop-shadow-[0_4px_20px_rgba(0,0,0,0.85)] font-mono animate-bounce">
                  {countdown}
                </span>
                <span className="mt-3 px-4 py-1.5 rounded-full bg-black/80 text-white font-bold text-xs uppercase tracking-wider border border-white/30 shadow-md">
                  {countdown > 1
                    ? (language === 'id' ? 'Berpose & bergerak… Live Photo direkam 🎥' : 'Move & pose… Recording Live Photo 🎥')
                    : (language === 'id' ? 'Tahan pose terbaikmu! 📸' : 'Hold your pose! 📸')}
                </span>
              </div>
            )}

            {/* Floating Top HUD Bar */}
            <div className="booth-camera-hud relative z-20 w-full flex items-center justify-between gap-2 p-2 sm:p-2.5 rounded-xl bg-white/90 backdrop-blur-md border border-[#2B2B2B]/12 shadow-xs">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-50 border border-red-200 text-red-600 font-mono text-[11px] font-bold">
                  <span className="w-2 h-2 rounded-full bg-red-500 animate-ping" />
                  <span>{boothSettings.mode === 'MODEL_1' ? (language === 'id' ? 'Otomatis' : 'Automatic') : (language === 'id' ? 'Per foto' : 'Guided')}</span>
                </span>
                <span className="text-xs font-black text-[#1E2D4D] hidden sm:inline">
                  Slot {currentSlotIndex + 1} dari {getBoothLayout(layoutId).shots}
                </span>
                {(availableCameras.length > 1 || (bridgeCameraStatus?.connected && bridgeCameraStatus?.supports_hardware_shutter)) && (
                  <select
                    aria-label={language === 'id' ? 'Ganti kamera aktif' : 'Switch active camera'}
                    value={usingBridgeDslr ? BRIDGE_DSLR_CAMERA_ID : selectedCameraId}
                    onChange={(e) => handleSelectBrowserCamera(e.target.value)}
                    className="hidden md:inline-block max-w-[205px] truncate rounded-lg border border-[#2B2B2B]/30 bg-[#EEF5FD] px-2 py-1 text-[11px] font-bold text-[#1E2D4D] focus:outline-none"
                    title={language === 'id' ? 'Ganti Kamera Aktif' : 'Switch Active Camera'}
                  >
                    {bridgeCameraStatus?.connected && bridgeCameraStatus?.supports_hardware_shutter && (
                      <option value={BRIDGE_DSLR_CAMERA_ID}>
                        {bridgeCameraStatus.model || 'Canon EOS DSLR'} ★ Shutter Fisik
                      </option>
                    )}
                    {availableCameras.map((cam) => (
                      <option key={cam.deviceId || cam.label} value={cam.deviceId}>
                        {cam.label}
                      </option>
                    ))}
                  </select>
                )}
              </div>

              {/* Dynamic Pose Suggestion */}
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFD100] border border-[#2B2B2B]/14 text-[#1E2D4D] text-[11px] font-bold shadow-2xs truncate max-w-[150px] sm:max-w-xs">
                <Sparkles className="w-3.5 h-3.5 shrink-0 text-[#1E2D4D]" />
                <span className="truncate">
                  {DEFAULT_POSE_GUIDANCE[currentSlotIndex % DEFAULT_POSE_GUIDANCE.length]}
                </span>
              </div>

              {/* Live Filter & Mirror Controls */}
              <div className="flex items-center gap-1.5 shrink-0">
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
                  className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FAF7F0] border border-[#2B2B2B]/14 text-[#1E2D4D] text-[11px] font-mono font-black hover:bg-[#FFD100] transition-all shadow-2xs shrink-0 cursor-pointer"
                  title="Ganti Filter Warna Live"
                >
                  <span>✨ {PHOTOBOOTH_FILTERS.find((f) => f.id === filterType)?.name || 'Original'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => setMirrorPreview((v) => !v)}
                  aria-pressed={mirrorPreview}
                  className={`inline-flex items-center gap-1 px-2.5 py-1 rounded-full border border-[#2B2B2B]/14 text-[11px] font-bold transition-all shrink-0 cursor-pointer ${
                    mirrorPreview ? 'bg-[#FFD100] text-[#1E2D4D]' : 'bg-white text-[#1E2D4D]'
                  }`}
                  title={language === 'id' ? 'Balik Cermin Kamera' : 'Toggle Mirror'}
                >
                  <RotateCw className="w-3 h-3" />
                  <span className="hidden sm:inline">{mirrorPreview ? 'Cermin' : 'Normal'}</span>
                </button>
              </div>

              {/* Countdown Phase Timer */}
              <div className="flex items-center gap-1.5 font-mono font-black text-xs sm:text-sm text-red-600 bg-red-50 px-2.5 py-1 rounded-lg border border-red-200 shrink-0">
                <Clock className="w-3.5 h-3.5 sm:w-4 sm:h-4 animate-pulse" />
                <span>{phaseSecondsLeft}s</span>
              </div>
            </div>

            {/* Floating Bottom Shutter Controls Deck */}
            <div className="booth-camera-deck relative z-20 w-full flex items-center justify-between gap-3 p-2.5 sm:p-3 rounded-2xl bg-white/90 backdrop-blur-md border border-[#2B2B2B]/12 shadow-sm">
              {/* Timer Toggle */}
              <button
                type="button"
                onClick={() => setUseCountdown((v) => !v)}
                className={`px-3 sm:px-4 py-2.5 rounded-xl border border-[#2B2B2B]/12 font-bold text-xs flex items-center gap-1.5 transition-all shadow-2xs ${
                  useCountdown
                    ? 'bg-[#FFD100] text-[#1E2D4D]'
                    : 'bg-white text-gray-600 hover:bg-gray-50'
                }`}
                title={`Rekam Live Photo & countdown ${liveDurationSec} detik sebelum jepret`}
              >
                <Clock className="w-4 h-4" />
                <span className="hidden sm:inline">{useCountdown ? `Live Timer ${liveDurationSec}s` : 'Jepret Instan'}</span>
                <span className="sm:hidden">{useCountdown ? `${liveDurationSec}s` : 'Instan'}</span>
              </button>

              {/* Tactile Arcade Shutter Button */}
              <button
                type="button"
                onClick={startCountdownAndShoot}
                disabled={isCapturingShot || countdown !== null || !cameraReady || capturedTakes.length >= getBoothLayout(layoutId).shots}
                className="group relative flex items-center gap-2.5 sm:gap-3 px-6 sm:px-8 py-3 rounded-full bg-gradient-to-b from-red-500 to-red-600 hover:from-red-600 hover:to-red-700 active:scale-95 text-white font-black text-sm sm:text-base uppercase tracking-wider border border-[#2B2B2B]/12 shadow-[0_4px_0_#233958,0_8px_16px_rgba(239,68,68,0.35)] transition-all disabled:opacity-50"
              >
                <div className="w-7 h-7 rounded-full bg-white/20 flex items-center justify-center group-hover:scale-110 transition-transform">
                  <Camera className="w-4 h-4 sm:w-5 sm:h-5" />
                </div>
                <span>
                  {countdown !== null
                    ? `Jepret dalam ${countdown}s...`
                    : isCapturingShot
                    ? (language === 'id' ? 'Tahan pose…' : 'Hold your pose…')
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
                  disabled={capturedTakes.length < getBoothLayout(layoutId).shots}
                  className="px-4 py-2.5 rounded-xl border border-[#2B2B2B]/12 bg-[#425D9A] hover:bg-[#354C82] text-white font-bold text-xs flex items-center gap-1.5 transition-all shadow-2xs disabled:opacity-40"
                >
                  <span>{language === 'id' ? 'Lanjut edit' : 'Edit photos'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              ) : (
                <div className="text-right pr-1">
                  <span className="text-[11px] font-mono font-black text-[#1E2D4D] block">
                    SLOT #{currentSlotIndex + 1}
                  </span>
                  <span className="text-[10px] text-[#1E2D4D]/70 hidden sm:block">
                    {getBoothLayout(layoutId).shots - currentSlotIndex} tersisa
                  </span>
                </div>
              )}
            </div>
          </div>

          <aside className="booth-capture-preview" aria-label={language === 'id' ? 'Pratinjau hasil cetak' : 'Print preview'}>
            <div className="booth-panel-heading"><span className="pp-eyebrow">{language === 'id' ? 'HASIL CETAK' : 'YOUR PRINT'}</span><strong>{capturedTakes.length} / {getBoothLayout(layoutId).shots}</strong></div>
            <BoothPrintPreview shots={capturedTakes} layout={layoutId} styleId={styleId} filter={filterType} title={customCaption} />
            <p>{getBoothLayout(layoutId).width} × {getBoothLayout(layoutId).height} px<br />{language === 'id' ? 'Rasio & potongan sesuai hasil akhir' : 'Exact final proportions & crop'}</p>
          </aside>

        </main>
      )}

      {/* ======================================================== */}
      {/* 4. MODEL 2: INSTANT REVIEW & RETAKE SCREEN               */}
      {/* ======================================================== */}
      {step === 'review' && model2PendingTake && (
        <main
          data-workspace="camera"
          className="flex-1 w-full min-h-0 p-2 sm:p-3 gap-3 items-stretch justify-center overflow-hidden animate-in fade-in duration-200"
        >
          {/* Review Main Console - Edge-to-Edge Photo Preview */}
          <div className="booth-camera-console flex-1 min-w-0 h-full relative rounded-2xl overflow-hidden border border-[#2B2B2B]/10 shadow-[0_14px_34px_-20px_rgba(24,34,52,0.14)] bg-[#111B27] flex flex-col justify-between p-3 sm:p-4">
            
            {/* Captured Photo Element - Fills Entire Viewfinder */}
            <img
              src={model2PendingTake}
              alt={`Hasil Foto Slot ${currentSlotIndex + 1}`}
              className="booth-camera-media"
            />

            {/* Framing Guides: Corner L-brackets */}
            <div aria-hidden="true" className="booth-camera-guides pointer-events-none z-10">
              <div className="absolute top-0 left-0 w-7 h-7 border-t-2 border-l-2 border-white/70 rounded-tl-sm shadow-xs" />
              <div className="absolute top-0 right-0 w-7 h-7 border-t-2 border-r-2 border-white/70 rounded-tr-sm shadow-xs" />
              <div className="absolute bottom-0 left-0 w-7 h-7 border-b-2 border-l-2 border-white/70 rounded-bl-sm shadow-xs" />
              <div className="absolute bottom-0 right-0 w-7 h-7 border-b-2 border-r-2 border-white/70 rounded-br-sm shadow-xs" />
            </div>

            {/* Floating Top HUD Bar */}
            <div className="booth-camera-hud relative z-20 w-full flex items-center justify-between gap-2 p-2 sm:p-2.5 rounded-xl bg-white/90 backdrop-blur-md border border-[#2B2B2B]/12 shadow-xs">
              <div className="flex items-center gap-2">
                <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-300 text-emerald-800 font-mono text-[11px] font-black">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-ping" />
                  <span>CEK HASIL FOTO</span>
                </span>
                <span className="text-xs font-black text-[#1E2D4D] hidden sm:inline">
                  Slot #{currentSlotIndex + 1} dari {getBoothLayout(layoutId).shots} Selesai!
                </span>
              </div>

              {/* Dynamic Prompt */}
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFD100] border border-[#2B2B2B]/14 text-[#1E2D4D] text-[11px] font-bold shadow-2xs truncate max-w-[240px] sm:max-w-md">
                <Sparkles className="w-3.5 h-3.5 shrink-0 text-[#1E2D4D]" />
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
                <div className="flex items-center gap-1.5 font-mono font-black text-xs text-[#1E2D4D] bg-[#FAF7F0] px-2.5 py-1 rounded-lg border border-[#2B2B2B]/20 shrink-0">
                  <span>SLOT {currentSlotIndex + 1}/{getBoothLayout(layoutId).shots}</span>
                </div>
              </div>
            </div>

            {/* Floating Bottom Decision Action Deck */}
            <div className="booth-camera-deck relative z-20 w-full flex items-center justify-between gap-3 p-2.5 sm:p-3 rounded-2xl bg-white/90 backdrop-blur-md border border-[#2B2B2B]/12 shadow-sm">
              {/* Retake Button (Red Accent) */}
              <button
                type="button"
                onClick={handleRetakeModel2Shot}
                className="group flex items-center gap-2 px-5 sm:px-7 py-3 rounded-xl border-2 border-red-500 bg-red-50 hover:bg-red-100 active:scale-95 text-red-600 font-black text-xs sm:text-sm uppercase tracking-wider transition-all shadow-2xs"
                title="Ambil ulang foto ini (Hotkey: R)"
              >
                <RotateCw className="w-4 h-4 group-hover:rotate-180 transition-transform duration-300" />
                <span>Foto Ulang</span>
                <span className="hidden sm:inline-block text-[10px] font-mono font-bold bg-white border border-red-300 px-1.5 py-0.5 rounded ml-1">
                  R
                </span>
              </button>

              {/* Informative text */}
              <span className="text-[11px] font-bold text-[#1E2D4D]/80 hidden md:inline text-center">
                Pilih <strong>Foto Ulang</strong> untuk ganti gaya, atau <strong>Gunakan Foto</strong> untuk lanjut.
              </span>

              {/* Accept Button (Hero Arcade Button) */}
              <button
                type="button"
                onClick={handleAcceptModel2Shot}
                className="group relative flex items-center gap-2.5 sm:gap-3 px-6 sm:px-9 py-3 sm:py-3.5 rounded-full bg-gradient-to-b from-[#233958] to-[#17273d] hover:from-[#1a2b40] hover:to-[#101b2a] active:scale-95 text-white font-black text-xs sm:text-sm uppercase tracking-wider border border-[#2B2B2B]/12 shadow-[0_4px_0_#233958,0_8px_16px_rgba(35,57,88,0.35)] transition-all"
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

          <aside className="booth-capture-preview">
            <div className="booth-panel-heading"><span className="pp-eyebrow">{language === 'id' ? 'CEK POTONGAN FOTO' : 'CHECK PHOTO CROP'}</span></div>
            <BoothPrintPreview shots={[...capturedTakes, model2PendingTake]} layout={layoutId} styleId={styleId} filter={filterType} title={customCaption} />
            <p>{language === 'id' ? 'Gunakan foto jika posisi di bingkai sudah pas.' : 'Keep the photo when the crop looks right.'}</p>
          </aside>

        </main>
      )}

      {/* ======================================================== */}
      {/* 5. STYLING & CURATION SCREEN                             */}
      {/* ======================================================== */}
      {step === 'styling' && (
        <main
          data-workspace="editor"
          className="flex-1 w-full min-h-0 p-3 sm:p-5 gap-4 sm:gap-6 items-stretch justify-center overflow-hidden animate-in fade-in duration-200"
        >
          
          {/* Left: Frame Preview (Physical Print Simulation) */}
          <div className="booth-editor-preview flex-1 min-w-0 h-full flex flex-col items-center justify-between bg-[#F8FAFC] border border-[#2B2B2B]/10 shadow-[0_14px_34px_-20px_rgba(24,34,52,0.14)] rounded-2xl p-4 overflow-hidden">
            <div className="w-full flex items-center justify-between pb-2 border-b border-[#2B2B2B]/15 shrink-0">
              <div className="flex items-center gap-1.5 bg-[#FAF7F0] p-1 rounded-lg border border-[#2B2B2B]/14">
                <button
                  type="button"
                  onClick={() => setIsLivePreview(false)}
                  className={`px-2.5 py-1 rounded text-[11px] font-mono font-black uppercase transition-all ${
                    !isLivePreview
                      ? 'bg-[#425D9A] text-white shadow-xs'
                      : 'text-[#1E2D4D] hover:bg-white/60'
                  }`}
                >
                  ✦ {language === 'id' ? 'Strip Cetak' : 'Print Strip'}
                </button>
                {(animatedVideoUrl || animatedGifUrl) && (
                  <button
                    type="button"
                    onClick={() => setIsLivePreview(true)}
                    className={`inline-flex items-center gap-1 px-2.5 py-1 rounded text-[11px] font-mono font-black uppercase transition-all ${
                      isLivePreview
                        ? 'bg-[#425D9A] text-white shadow-xs'
                        : 'text-[#1E2D4D] hover:bg-white/60'
                    }`}
                  >
                    <Film className="w-3 h-3 text-[#FFD100]" />
                    <span>{language === 'id' ? 'Strip Gerak' : 'Motion Strip'}</span>
                    <span className="w-1.5 h-1.5 rounded-full bg-red-500 animate-pulse" />
                  </button>
                )}
              </div>
              <span className="text-[11px] font-mono font-bold text-red-600 bg-red-50 border border-red-200 px-2.5 py-0.5 rounded-lg flex items-center gap-1.5">
                <Clock className="w-3.5 h-3.5 animate-pulse" />
                <span>{designPreviewRef.current ? (language === 'id' ? 'Contoh desain' : 'Design preview') : `${language === 'id' ? 'Sisa waktu' : 'Time left'}: ${phaseSecondsLeft}s`}</span>
              </span>
            </div>

            <div className="booth-editor-art flex-1 w-full min-h-0 flex items-center justify-center py-2">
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
                <StudioLoader
                  variant="section"
                  compact
                  label={language === 'id' ? 'Menyiapkan pratinjau strip…' : 'Preparing strip preview…'}
                />
              )}
            </div>

            <div className="w-full pt-2 border-t border-[#2B2B2B]/15 text-center shrink-0">
              <span className="text-[11px] font-mono text-[#1E2D4D]/70">
                {getBoothLayout(layoutId).width} × {getBoothLayout(layoutId).height} px · {language === 'id' ? 'Periksa potongan foto sebelum selesai' : 'Check your photo crop before finishing'}
              </span>
            </div>
          </div>

          {/* Right: Fixed Zero-Scroll Tabbed Studio Controls */}
          <div className="booth-editor-controls w-full lg:w-[460px] shrink-0 bg-white border border-[#2B2B2B]/10 shadow-[0_14px_34px_-20px_rgba(24,34,52,0.14)] rounded-2xl p-3.5 sm:p-4 flex flex-col justify-between overflow-hidden h-full max-h-full gap-2.5">
            {/* Compact Header + 4-Tab Bar */}
            <div className="shrink-0 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-base sm:text-lg font-black text-[#1E2D4D] tracking-tight">
                  {language === 'id' ? 'Racik kenangan lo.' : 'Make it yours.'}
                </h3>
                <span className="text-[10.5px] font-mono font-bold text-[#84254f] truncate max-w-[180px]">
                  {BOOTH_STYLES.find((s) => s.id === styleId)?.name || 'PP 3.0 Sunburst A5'}
                </span>
              </div>

              <div className="grid grid-cols-4 gap-1.5" role="tablist" aria-label="Menu editor photostrip">
                {([
                  ['frame', language === 'id' ? `Bingkai` : 'Frames'],
                  ['layout', language === 'id' ? `Layout (${allowedBoothLayouts.length})` : `Layout (${allowedBoothLayouts.length})`],
                  ['filter', language === 'id' ? 'Filter' : 'Filter'],
                  ['caption', language === 'id' ? 'Judul' : 'Title'],
                ] as const).map(([key, label]) => {
                  const active = editorTab === key;
                  return (
                    <button
                      key={key}
                      type="button"
                      role="tab"
                      aria-selected={active}
                      onClick={() => setEditorTab(key)}
                      className={`!min-h-[34px] px-2 py-1.5 rounded-xl border-[1.5px] text-[11px] font-black transition-all cursor-pointer ${
                        active
                          ? 'bg-[#84254f] text-[#fff8dd] border-[#5b1c39] shadow-[2px_2px_0_#5b1c39]'
                          : 'bg-[#fffaf0] text-[#17352f] border-[#c5b694] hover:bg-[#f8e6b9]'
                      }`}
                    >
                      {label}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Active Tab Body (Zero Scrollbar, Fixed Fit) */}
            <div className="flex-1 min-h-0 overflow-hidden flex flex-col justify-center">
              {editorTab === 'frame' && (
                <BoothFramePicker
                  layout={layoutId}
                  value={styleId}
                  allowedStyles={boothSettings.allowedStyles}
                  paginated
                  pageSize={6}
                  onChange={(id) => {
                    setStyleId(id);
                    renderStripWith({ style: id });
                  }}
                />
              )}

              {editorTab === 'layout' && (
                <div className="space-y-2.5">
                  <p className="text-[11px] font-bold text-[#48625a]">
                    {language === 'id'
                      ? `Pilih tata letak A5 (${capturedTakes.length} foto tersedia):`
                      : `Choose A5 layout (${capturedTakes.length} shots captured):`}
                  </p>
                  <div className="grid grid-cols-2 gap-2">
                    {allowedBoothLayouts.map((l) => {
                      const isSelected = layoutId === l.id;
                      return (
                        <button
                          aria-pressed={layoutId === l.id}
                          disabled={l.shots > capturedTakes.length}
                          key={l.id}
                          onClick={() => {
                            setLayoutId(l.id);
                            videoRenderedLayoutRef.current = null;
                            gifRenderedLayoutRef.current = null;
                            setAnimatedVideoBase64(null);
                            setAnimatedVideoUrl(null);
                            renderStripWith({ layout: l.id });
                          }}
                          className={`p-2.5 rounded-xl border-2 text-left transition-all flex items-center gap-2 cursor-pointer ${
                            isSelected
                              ? 'bg-[#84254f] text-[#fff8dd] border-[#5b1c39] shadow-2xs'
                              : 'bg-white border-[#c5b694] hover:border-[#84254f] text-[#17352f]'
                          }`}
                        >
                          <div
                            className={`shrink-0 w-7 h-9 rounded p-1 border grid gap-0.5 ${
                              l.id === 'a5-cinema-3' ? 'grid-cols-1' : 'grid-cols-2'
                            } ${
                              isSelected
                                ? 'bg-white/15 border-white/40'
                                : 'bg-[#17352f]/5 border-[#c5b694]'
                            }`}
                          >
                            {l.id === 'a5-collage' || l.id === 'a5-trio' ? (
                              <>
                                <span className={`col-span-2 rounded-xs ${isSelected ? 'bg-white' : 'bg-[#17352f]/45'}`} />
                                <span className={`rounded-xs ${isSelected ? 'bg-white/80' : 'bg-[#17352f]/35'}`} />
                                <span className={`rounded-xs ${isSelected ? 'bg-white/80' : 'bg-[#17352f]/35'}`} />
                              </>
                            ) : l.id === 'a5-cinema-3' ? (
                              <>
                                <span className={`rounded-xs ${isSelected ? 'bg-white' : 'bg-[#17352f]/45'}`} />
                                <span className={`rounded-xs ${isSelected ? 'bg-white' : 'bg-[#17352f]/45'}`} />
                                <span className={`rounded-xs ${isSelected ? 'bg-white' : 'bg-[#17352f]/45'}`} />
                              </>
                            ) : l.id === 'a5-spotlight-5' ? (
                              <>
                                <span className={`row-span-2 rounded-xs ${isSelected ? 'bg-white' : 'bg-[#17352f]/45'}`} />
                                <span className={`rounded-xs ${isSelected ? 'bg-white/80' : 'bg-[#17352f]/35'}`} />
                                <span className={`rounded-xs ${isSelected ? 'bg-white/80' : 'bg-[#17352f]/35'}`} />
                              </>
                            ) : l.id === 'a5-duo-strip' ? (
                              <>
                                <span className={`rounded-xs ${isSelected ? 'bg-white' : 'bg-[#17352f]/40'}`} />
                                <span className={`rounded-xs ${isSelected ? 'bg-white' : 'bg-[#17352f]/40'}`} />
                                <span className={`rounded-xs ${isSelected ? 'bg-white' : 'bg-[#17352f]/40'}`} />
                                <span className={`rounded-xs ${isSelected ? 'bg-white' : 'bg-[#17352f]/40'}`} />
                                <span className={`rounded-xs ${isSelected ? 'bg-white' : 'bg-[#17352f]/40'}`} />
                                <span className={`rounded-xs ${isSelected ? 'bg-white' : 'bg-[#17352f]/40'}`} />
                              </>
                            ) : (
                              <>
                                <span className={`rounded-xs ${isSelected ? 'bg-white' : 'bg-[#17352f]/40'}`} />
                                <span className={`rounded-xs ${isSelected ? 'bg-white' : 'bg-[#17352f]/40'}`} />
                                <span className={`rounded-xs ${isSelected ? 'bg-white' : 'bg-[#17352f]/40'}`} />
                                <span className={`rounded-xs ${isSelected ? 'bg-white' : 'bg-[#17352f]/40'}`} />
                              </>
                            )}
                          </div>
                          <div className="flex-1 min-w-0">
                            <div className="flex items-center justify-between gap-1">
                              <span className="font-black text-[11px] leading-tight truncate">{l.name}</span>
                              {isSelected && <Check className="w-3.5 h-3.5 text-[#f7c65b] shrink-0" />}
                            </div>
                            <span className={`text-[10px] font-mono leading-tight ${isSelected ? 'text-[#f7c65b]' : 'text-[#48625a]'}`}>
                              {l.shots} {language === 'id' ? 'Foto · A5' : 'Shots · A5'}
                            </span>
                          </div>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {editorTab === 'filter' && (
                <div className="space-y-3">
                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-[11px] font-black text-[#1E2D4D] uppercase tracking-wide">
                        {language === 'id' ? 'Warna Foto' : 'Photo Colour'}
                      </label>
                      <span className="text-[11px] font-mono font-bold text-[#AD294F]">
                        {PHOTOBOOTH_FILTERS.find((f) => f.id === filterType)?.name || 'Original'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2">
                      {PHOTOBOOTH_FILTERS.map((f) => {
                        const isSelected = filterType === f.id;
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
                            aria-pressed={filterType === f.id}
                            onClick={() => {
                              setFilterType(f.id);
                              videoRenderedFilterRef.current = null;
                              gifRenderedFilterRef.current = null;
                              setAnimatedVideoBase64(null);
                              setAnimatedVideoUrl(null);
                              setOriginalVideoBase64(null);
                              renderStripWith({ filter: f.id });
                            }}
                            className={`p-2 rounded-xl border-2 text-center transition-all flex flex-col items-center justify-center gap-1 relative cursor-pointer ${
                              isSelected
                                ? 'bg-[#1E2D4D] text-white border-[#2B2B2B]/14 shadow-2xs'
                                : 'bg-white border-[#2B2B2B]/20 hover:border-[#2B2B2B]/14 text-[#1E2D4D]'
                            }`}
                          >
                            <div className="relative">
                              <div
                                className={`w-7 h-7 rounded-full bg-gradient-to-tr ${grad} border border-white/70 shadow-xs`}
                              />
                              {isSelected && (
                                <span className="absolute -top-1 -right-1 w-3.5 h-3.5 rounded-full bg-[#F4BE2A] text-[#1D304D] flex items-center justify-center">
                                  <Check className="w-2.5 h-2.5 stroke-[3]" />
                                </span>
                              )}
                            </div>
                            <span className="font-black text-[11px] leading-tight">{f.name}</span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  <div>
                    <div className="flex items-center justify-between mb-1.5">
                      <label className="block text-[11px] font-black text-[#1E2D4D] uppercase tracking-wide">
                        {language === 'id' ? 'Mode Gerak Video' : 'Video Motion'}
                      </label>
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
                        className={`py-2.5 px-3 rounded-xl border-2 text-xs font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                          loopMode === 'natural'
                            ? 'bg-[#425D9A] text-white border-[#2B2B2B]/14 shadow-2xs'
                            : 'bg-white text-[#1E2D4D] border-[#2B2B2B]/20 hover:border-[#2B2B2B]/14'
                        }`}
                      >
                        <span>Loop Alami</span>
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
                        className={`py-2.5 px-3 rounded-xl border-2 text-xs font-black transition-all flex items-center justify-center gap-1.5 cursor-pointer ${
                          loopMode === 'boomerang'
                            ? 'bg-[#425D9A] text-white border-[#2B2B2B]/14 shadow-2xs'
                            : 'bg-white text-[#1E2D4D] border-[#2B2B2B]/20 hover:border-[#2B2B2B]/14'
                        }`}
                      >
                        <span>Boomerang</span>
                      </button>
                    </div>
                  </div>
                </div>
              )}

              {editorTab === 'caption' && (
                <div className="space-y-3">
                  <div>
                    <label className="block text-xs font-black text-[#1E2D4D] mb-1.5 uppercase tracking-wide">
                      {language === 'id' ? 'Judul pada Strip Foto' : 'Strip Caption'}
                    </label>
                    <input
                      type="text"
                      maxLength={30}
                      aria-label={language === 'id' ? 'Teks pada strip' : 'Strip caption'}
                      value={customCaption}
                      onChange={(e) => {
                        const val = e.target.value;
                        setCustomCaption(val);
                        renderStripWith({ caption: val });
                      }}
                      placeholder="POWERPLAY 3.0"
                      className="w-full px-3.5 py-2.5 rounded-xl border-2 border-[#c5b694] font-bold text-sm text-[#1E2D4D] bg-white focus:outline-none focus:border-[#84254f]"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <span className="block text-[10.5px] font-bold text-[#48625a] uppercase tracking-wider">
                      {language === 'id' ? 'Pilihan Cepat:' : 'Quick Presets:'}
                    </span>
                    <div className="grid grid-cols-2 gap-1.5">
                      {['POWERPLAY 3.0', "ELEKTRO UNS '26", 'URIPE SI PITUNG', 'BEST CREW 2026'].map((preset) => (
                        <button
                          key={preset}
                          type="button"
                          onClick={() => {
                            setCustomCaption(preset);
                            renderStripWith({ caption: preset });
                          }}
                          className={`py-2 px-2.5 rounded-xl border text-[11px] font-black transition-colors cursor-pointer ${
                            customCaption === preset
                              ? 'bg-[#84254f] text-[#fff8dd] border-[#5b1c39]'
                              : 'bg-white text-[#17352f] border-[#c5b694] hover:bg-[#fff3d1]'
                          }`}
                        >
                          {preset}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>
              )}
            </div>

            {/* Bottom Finalize CTA (Always visible, zero scrolling needed!) */}
            <div className="booth-editor-finish pt-2.5 border-t border-[#2B2B2B]/15 shrink-0">
              <button
                onClick={finalizeAndGenerateQR}
                disabled={finalizing}
                className="w-full py-3.5 rounded-xl bg-gradient-to-r from-[#233958] to-[#1e324d] hover:from-[#1a2b40] hover:to-[#162436] text-white text-xs font-black uppercase tracking-wider shadow-xs transition-all flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
              >
                <QrCode className="w-4 h-4" />
                <span>{finalizing ? 'Menyimpan & Membuat QR…' : (language === 'id' ? 'Selesai & ambil kenangan' : 'Finish & get my photos')}</span>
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
        <main className="flex-1 w-full min-h-0 overflow-hidden flex flex-col items-center justify-center p-2.5 sm:p-4 animate-in fade-in duration-200">
          <div className="max-w-5xl w-full max-h-full bg-white rounded-3xl border border-[#2B2B2B]/10 overflow-hidden shadow-[0_14px_34px_-20px_rgba(24,34,52,0.14)] flex flex-col items-center text-center">
            <div className="pp-gigi-balang pp-gigi-balang-sm shrink-0" aria-hidden="true" />
            <div className="w-full p-4 sm:p-6 flex flex-col items-center min-h-0">
            
            <h2 className="text-xl sm:text-3xl font-black text-[#1E2D4D] tracking-tight uppercase">
              {language === 'id' ? 'Kenangan siap dibawa pulang.' : 'Your memories, ready to keep.'}
            </h2>
            <p className="text-xs sm:text-sm text-gray-600 mt-1 max-w-xl leading-snug">
              Pindai kode QR dengan kamera smartphone Anda untuk mengakses dan menyimpan foto digital secara langsung.
            </p>

            {/* Delivery Card: QR on Left, Strip on Right */}
            <div className="mt-4 w-full grid grid-cols-1 md:grid-cols-2 gap-5 items-center bg-[#F3F7FC] p-4 sm:p-5 rounded-2xl border border-[#2B2B2B]/20">
              
              {/* QR Code Presentation (Local SVG/DataURL) */}
              <div className="flex flex-col items-center">
                <div className="booth-result-qr">
                  <LocalQRCode
                    value={
                      qrResult.claimUrl.startsWith('http')
                        ? qrResult.claimUrl
                        : `${(
                            process.env.NEXT_PUBLIC_CLIENT_VAULT_URL ||
                            process.env.NEXT_PUBLIC_CLAIM_BASE_URL ||
                            process.env.NEXT_PUBLIC_CLIENT_CLAIM_URL ||
                            (typeof window !== 'undefined' ? window.location.origin : '')
                          ).replace(/\/$/, '')}${qrResult.claimUrl}`
                    }
                    size={208}
                  />
                </div>
                <span className="mt-2.5 px-3.5 py-1 rounded-full bg-[#1E2D4D] text-white text-[11px] font-mono font-bold uppercase tracking-wider">
                  Scan dengan Kamera HP
                </span>
                <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                  <button
                    type="button"
                    onClick={() => setShowZoomQr(true)}
                    className="inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-[#2B2B2B]/14 bg-white hover:bg-[#FAF7F0] text-[#1E2D4D] text-xs font-mono font-bold transition-all shadow-xs cursor-pointer"
                  >
                    <ZoomIn className="w-3.5 h-3.5 text-[#5076AE]" />
                    <span>Perbesar QR</span>
                  </button>
                </div>

                {/* Live Upload Progress Indicator for This Session */}
                {(() => {
                  const isDone = qrResult.uploadStatus === 'COMPLETED' || currentUploadJob?.status === 'completed';
                  const isFailed = !isDone && currentUploadJob?.status === 'failed';
                  const stage = currentUploadJob?.stage || 'queued';
                  const pct = isDone ? 100 : (currentUploadJob?.progress ?? 4);
                  const loadedMb = currentUploadJob?.loadedBytes ? (currentUploadJob.loadedBytes / (1024 * 1024)).toFixed(1) : null;
                  const totalMb = currentUploadJob?.totalBytes ? (currentUploadJob.totalBytes / (1024 * 1024)).toFixed(1) : null;

                  if (isDone) {
                    return (
                      <div className="mt-3 w-full max-w-xs px-3 py-2 rounded-xl bg-emerald-50 border border-emerald-300 text-emerald-800 text-[11px] font-bold flex items-center justify-center gap-1.5">
                        <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                        <span>{language === 'id' ? 'Foto & video sudah terunggah — siap diunduh!' : 'All photos & videos uploaded — ready!'}</span>
                      </div>
                    );
                  }

                  if (isFailed) {
                    return (
                      <div className="mt-3 w-full max-w-xs px-3 py-2 rounded-xl bg-red-50 border border-red-300 text-red-800 text-[11px] space-y-1.5 text-left">
                        <div className="flex items-start gap-1.5 font-bold">
                          <AlertCircle className="w-4 h-4 text-red-600 shrink-0 mt-0.5" />
                          <span>{language === 'id' ? 'Unggahan sempat terganggu (dicoba ulang otomatis).' : 'Upload interrupted (retrying automatically).'}</span>
                        </div>
                        {currentUploadJob?.lastError && (
                          <p className="text-[10px] text-red-700/90 leading-snug line-clamp-2">{currentUploadJob.lastError}</p>
                        )}
                        <button
                          type="button"
                          onClick={() => retryUploadJob(qrResult.sessionId)}
                          className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-600 hover:bg-red-700 text-white text-[10px] font-black uppercase tracking-wide cursor-pointer"
                        >
                          <RefreshCw className="w-3 h-3" />
                          <span>{language === 'id' ? 'Coba Unggah Lagi' : 'Retry Upload'}</span>
                        </button>
                      </div>
                    );
                  }

                  const label =
                    stage === 'processing'
                      ? (language === 'id' ? 'Memproses video & galeri di server…' : 'Processing video & gallery on server…')
                      : stage === 'uploading'
                      ? (language === 'id'
                          ? `Mengunggah ke server…${loadedMb && totalMb ? ` (${loadedMb}/${totalMb} MB)` : ''}`
                          : `Uploading to server…${loadedMb && totalMb ? ` (${loadedMb}/${totalMb} MB)` : ''}`)
                      : (language === 'id' ? 'Menunggu antrean unggah…' : 'Queued for upload…');

                  return (
                    <div className="mt-3 w-full max-w-xs px-3 py-2 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 space-y-1.5 text-left">
                      <div className="flex items-center justify-between gap-2 text-[10.5px] font-bold">
                        <span className="inline-flex items-center gap-1.5 truncate">
                          <RefreshCw className="w-3 h-3 text-amber-700 animate-spin shrink-0" />
                          <span className="truncate">{label}</span>
                        </span>
                        <span className="font-mono font-black text-amber-900 shrink-0">{pct}%</span>
                      </div>
                      <div className="w-full h-2 rounded-full bg-amber-200/80 overflow-hidden">
                        <div
                          className={`h-full rounded-full bg-gradient-to-r from-[#d97706] to-[#84254f] transition-all duration-300 ${stage === 'processing' ? 'animate-pulse' : ''}`}
                          style={{ width: `${Math.max(6, Math.min(100, pct))}%` }}
                        />
                      </div>
                      <p className="text-[10px] text-amber-900/85 leading-snug">
                        {language === 'id'
                          ? 'QR sudah bisa di-scan sekarang. Foto akan otomatis muncul di HP begitu unggahan selesai.'
                          : 'You can scan the QR now. Photos will appear automatically on your phone once uploaded.'}
                      </p>
                    </div>
                  );
                })()}
              </div>

              {/* Final Strip Preview */}
              <div className="flex flex-col items-center">
                {finalStripUrl && (
                  <img
                    src={finalStripUrl}
                    alt="Final Strip"
                    className="max-h-[34vh] w-auto object-contain drop-shadow-[0_10px_24px_rgba(35,57,88,0.28)] rounded-md"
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
            <div className="mt-3.5 w-full flex flex-col sm:flex-row items-center justify-between gap-3 pt-3 border-t border-[#2B2B2B]/15 shrink-0">
              <div className="flex items-center gap-2 text-xs font-mono font-bold text-gray-600">
                <Clock className={`w-4 h-4 ${isCurrentUploadActive ? 'text-amber-600' : 'text-red-500 animate-pulse'}`} />
                {isCurrentUploadActive ? (
                  <span className="text-amber-800">{language === 'id' ? 'Menunggu unggahan selesai…' : 'Waiting for upload…'}</span>
                ) : (
                  <>
                    <span>Reset otomatis dalam:</span>
                    <span className="text-red-600 font-black text-sm">{autoResetSeconds}s</span>
                  </>
                )}
              </div>

              <div className="flex flex-wrap items-center gap-2.5 w-full sm:w-auto">
                {/* Printer Status Badge */}
                <span className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-emerald-50 border-2 border-emerald-300 text-emerald-800 text-[11px] font-mono font-bold">
                  <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
                  <span>{language === 'id' ? 'Cetak sesuai kesiapan printer' : 'Print when printer is available'}</span>
                </span>

                {/* PHYSICAL PRINT BUTTON (Bridge / Spooler) */}
                <button
                  type="button"
                  onClick={handlePrintSilent}
                  disabled={isPrinting}
                  className="w-full sm:w-auto px-5 py-3 rounded-xl bg-[#5076AE] hover:bg-[#3f6091] text-white text-xs font-black uppercase tracking-wider shadow-xs border border-[#2B2B2B]/12 transition-all flex items-center justify-center gap-2"
                >
                  <Printer className="w-4 h-4" />
                  <span>{isPrinting ? 'Mencetak…' : `Cetak Fisik (${boothSettings.printerCopies || 1} Lembar)`}</span>
                </button>

                {/* STANDARD DESKTOP PRINTER (A5 / Browser Print Dialog) */}
                {finalStripUrl && (
                  <button
                    type="button"
                    onClick={() =>
                      printImageViaBrowser(
                        finalStripUrl,
                        layoutId,
                        `PowerPlay 3.0 (${getBoothLayout(layoutId).name})`
                      )
                    }
                    className="w-full sm:w-auto px-4 py-3 rounded-xl bg-[#f5c65f] hover:bg-[#ffd87c] text-[#17352f] text-xs font-black uppercase tracking-wider border-[1.5px] border-[#a97822] shadow-[2px_3px_0_#a97822] transition-all flex items-center justify-center gap-2 cursor-pointer"
                    title={language === 'id' ? 'Cetak langsung lewat dialog printer biasa (mendukung kertas A5)' : 'Print via standard desktop printer dialog (supports A5)'}
                  >
                    <Printer className="w-4 h-4" />
                    <span>{isA5Layout(layoutId) ? 'Cetak A5 (Printer Biasa)' : 'Cetak Printer Biasa'}</span>
                  </button>
                )}

                {/* ADMIN PIN-PROTECTED REPRINT BUTTON */}
                <button
                  type="button"
                  onClick={async () => {
                    setIsAdminDrawerOpen(true);
                  }}
                  disabled={isPrinting}
                  className="px-3.5 py-3 rounded-xl bg-white hover:bg-gray-100 text-[#1E2D4D] text-[11px] font-bold uppercase tracking-wider border border-[#2B2B2B]/30 transition-all flex items-center justify-center gap-1.5 cursor-pointer"
                  title="Cetak Ulang dengan Otorisasi Admin"
                >
                  <ShieldCheck className="w-3.5 h-3.5 text-[#1E2D4D]" />
                  <span>Cetak Ulang</span>
                </button>

                {/* NEXT VISITOR CTA */}
                <button
                  type="button"
                  onClick={resetToIdle}
                  className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#425D9A] hover:bg-[#354C82] text-white text-xs font-black uppercase tracking-wider shadow-xs border border-[#2B2B2B]/12 transition-all flex items-center justify-center gap-2"
                >
                  <span>Pengunjung Berikutnya / Selesai</span>
                  <ArrowRight className="w-4 h-4" />
                </button>
              </div>
            </div>
            </div>

          </div>
        </main>
      )}

      {/* Full-Screen Studio Developing Modal during Finalization */}
      {finalizing && (
        <div className="fixed inset-0 z-50 bg-[#142338]/80 backdrop-blur-md flex items-center justify-center p-4 animate-in fade-in duration-200">
          <div className="bg-[#FFFDF8] border border-[#1D304D]/16 rounded-3xl max-w-md w-full shadow-[0_28px_64px_-20px_rgba(0,0,0,0.55)] overflow-hidden text-center relative">
            <div className="pp-gigi-balang pp-gigi-balang-sm" aria-hidden="true" />
            <div className="p-7 sm:p-9 flex flex-col items-center">
              {/* Bespoke 6-Blade Optical Aperture Emblem */}
              <div className="mb-5">
                <ApertureMark size={56} />
              </div>

              <p className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#D12730] mb-1">
                {language === 'id' ? `Tahap ${finalizeStepNum} dari 4` : `Step ${finalizeStepNum} of 4`}
              </p>

              <h3 className="font-display text-2xl font-extrabold text-[#1D304D] tracking-tight mb-1.5">
                {finalizeStepTitle}
              </h3>
              <p className="text-xs sm:text-[13px] text-[#52647D] mb-6 min-h-[36px] flex items-center justify-center leading-relaxed max-w-xs">
                {finalizeStepDetail}
              </p>

              {/* Sleek Betawi Woven Progress Bar */}
              <div className="w-full bg-[#EFE7D5] rounded-full h-2 overflow-hidden mb-2.5">
                <div
                  className="h-full rounded-full transition-all duration-300"
                  style={{
                    width: `${finalizeProgress}%`,
                    background: 'linear-gradient(90deg, #C82337 0%, #F4BE2A 50%, #178083 100%)',
                  }}
                />
              </div>

              <div className="w-full flex justify-between text-[11px] font-mono text-[#52647D] mb-5">
                <span>{finalizeStepBadge}</span>
                <span className="font-semibold text-[#1D304D]">{finalizeProgress}%</span>
              </div>

              <p className="text-[11px] text-[#52647D]">
                {language === 'id'
                  ? 'Mohon tunggu sejenak, kode QR dan hasil cetak segera siap.'
                  : 'Just a moment, your QR code and print output are almost ready.'}
              </p>
            </div>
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
            className="bg-white p-7 sm:p-9 rounded-3xl border border-[#2B2B2B]/10 shadow-2xl flex flex-col items-center max-w-sm w-full text-center relative cursor-default"
          >
            <button type="button" aria-label="Tutup"
              onClick={() => setShowZoomQr(false)}
              className="cam-icon-button absolute top-3.5 right-3.5 p-1.5 rounded-full hover:bg-gray-100 text-gray-500 transition-colors"
              title="Tutup"
            >
              <X className="w-5 h-5" />
            </button>

            <span className="px-3 py-1 rounded-full bg-[#FFD100] text-[#1E2D4D] text-[10px] font-mono font-black uppercase tracking-wider mb-4 border border-[#2B2B2B]/14">
              Scan dengan Kamera Smartphone
            </span>

            <div className="p-3 bg-white rounded-2xl border border-[#2B2B2B]/12 shadow-sm">
              <LocalQRCode
                value={
                  qrResult.claimUrl.startsWith('http')
                    ? qrResult.claimUrl
                    : `${(
                        process.env.NEXT_PUBLIC_CLIENT_VAULT_URL ||
                        process.env.NEXT_PUBLIC_CLAIM_BASE_URL ||
                        process.env.NEXT_PUBLIC_CLIENT_CLAIM_URL ||
                        (typeof window !== 'undefined' ? window.location.origin : '')
                      ).replace(/\/$/, '')}${qrResult.claimUrl}`
                }
                size={260}
              />
            </div>

            <p className="text-xs font-bold text-[#1E2D4D]/80 mt-4 leading-relaxed">
              Arahkan kamera smartphone Anda ke kode QR di atas untuk membuka galeri foto & video strip Anda.
            </p>

            <button
              onClick={() => setShowZoomQr(false)}
              className="mt-5 w-full py-2.5 rounded-xl border border-[#2B2B2B]/12 bg-[#1E2D4D] text-white text-xs font-black uppercase tracking-wider shadow-2xs hover:bg-[#16223C] transition-all"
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
        onSettingsUpdated={(newSettings) => {
          const adapterChanged = (newSettings.cameraAdapter || 'opencv') !== cameraAdapterRef.current;
          cameraAdapterRef.current = newSettings.cameraAdapter || 'opencv';
          setBoothSettings(newSettings);
          getPaymentConfig().then(setPaymentConfig).catch(() => {});
          void refreshBridgeCameraStatus();
          if (adapterChanged && ['guidance', 'capturing'].includes(stepRef.current)) {
            void startCamera(undefined, true);
          }
        }}
      />

      {/* Inactivity Auto-Reset Warning Banner */}
      {inactivityWarningSecs !== null && (
        <div
          role="alert"
          className="fixed bottom-5 left-1/2 -translate-x-1/2 z-[110] max-w-md w-[92vw] bg-[#1E2D4D] text-white rounded-2xl border-2 border-[#FFD100] px-4 py-3 shadow-2xl flex items-center justify-between gap-3 animate-in fade-in slide-in-from-bottom-3 duration-200"
        >
          <div className="flex items-center gap-2.5 min-w-0">
            <Clock className="w-4 h-4 text-[#FFD100] shrink-0" />
            <p className="text-xs font-bold leading-snug">
              {language === 'id'
                ? `Masih di sini? Kembali ke layar awal dalam ${inactivityWarningSecs} detik.`
                : `Still there? Returning to start in ${inactivityWarningSecs}s.`}
            </p>
          </div>
          <button
            type="button"
            onClick={() => {
              lastActivityRef.current = Date.now();
              setInactivityWarningSecs(null);
            }}
            className="shrink-0 px-3 py-1.5 rounded-xl bg-[#FFD100] text-[#1E2D4D] text-xs font-black cursor-pointer hover:bg-[#F2C600]"
          >
            {language === 'id' ? 'Lanjut' : 'Stay'}
          </button>
        </div>
      )}

      {/* Operator PIN Cash / Voucher Bypass Modal */}
      {showBypassModal && (
        <div className="fixed inset-0 z-[120] bg-[#1E2D4D]/75 backdrop-blur-sm flex items-center justify-center p-4 animate-in fade-in duration-150">
          <div className="max-w-sm w-full bg-white rounded-3xl border border-[#2B2B2B]/14 p-6 shadow-2xl text-[#1E2D4D]">
            <div className="flex items-center justify-between mb-3">
              <span className="inline-flex items-center gap-1.5 font-mono text-[10px] font-black uppercase bg-[#FFD100] border border-[#2B2B2B]/14 px-2.5 py-0.5 rounded-full">
                <Lock className="w-3 h-3" />
                <span>{language === 'id' ? 'KONFIRMASI PANITIA' : 'STAFF OVERRIDE'}</span>
              </span>
              <button
                type="button"
                onClick={() => setShowBypassModal(false)}
                aria-label="Tutup"
                className="p-1.5 rounded-lg text-gray-500 hover:bg-gray-100 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <h3 className="text-lg font-black tracking-tight">
              {language === 'id' ? 'Bayar Tunai / Voucher' : 'Cash / Voucher Confirmation'}
            </h3>
            <p className="text-xs text-[#5C6573] mt-1 mb-4">
              {language === 'id'
                ? 'Gunakan saat QRIS terkendala atau tamu membayar tunai / pakai voucher panitia. Transaksi tetap tercatat di laporan.'
                : 'Use when QRIS is unavailable or guest pays cash / uses staff voucher. Logged in financial report.'}
            </p>

            <form onSubmit={handleOperatorBypassSubmit} className="space-y-3">
              <div className="grid grid-cols-2 gap-2">
                <button
                  type="button"
                  onClick={() => setBypassMethod('CASH')}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-black transition-all cursor-pointer ${
                    bypassMethod === 'CASH'
                      ? 'bg-[#1E2D4D] text-white border-[#1E2D4D]'
                      : 'bg-[#FAF7F0] text-[#1E2D4D] border-[#2B2B2B]/15'
                  }`}
                >
                  {language === 'id' ? `Tunai (Rp ${(boothSettings.price || 25000).toLocaleString('id-ID')})` : 'Cash'}
                </button>
                <button
                  type="button"
                  onClick={() => setBypassMethod('VOUCHER')}
                  className={`py-2.5 px-3 rounded-xl border text-xs font-black transition-all cursor-pointer ${
                    bypassMethod === 'VOUCHER'
                      ? 'bg-[#1E2D4D] text-white border-[#1E2D4D]'
                      : 'bg-[#FAF7F0] text-[#1E2D4D] border-[#2B2B2B]/15'
                  }`}
                >
                  {language === 'id' ? 'Voucher / Gratis (Rp 0)' : 'Voucher (Free)'}
                </button>
              </div>

              <div>
                <label htmlFor="operator-bypass-pin" className="block text-[11px] font-black uppercase text-[#5C6573] mb-1">
                  {language === 'id' ? 'PIN Operator' : 'Operator PIN'}
                </label>
                <input
                  id="operator-bypass-pin"
                  name="booth_operator_pin_code"
                  type="text"
                  inputMode="numeric"
                  autoComplete="off"
                  autoCorrect="off"
                  spellCheck={false}
                  autoFocus
                  required
                  value={bypassPin}
                  onChange={(e) => setBypassPin(e.target.value)}
                  placeholder="••••"
                  style={{ WebkitTextSecurity: 'disc' } as React.CSSProperties}
                  className="w-full px-3.5 py-2.5 rounded-xl border border-[#2B2B2B]/20 bg-[#FAF7F0] text-sm font-mono font-black tracking-[0.25em] text-center focus:outline-none focus:border-[#425D9A]"
                />
              </div>

              <div>
                <label htmlFor="operator-bypass-note" className="block text-[11px] font-black uppercase text-[#5C6573] mb-1">
                  {language === 'id' ? 'Catatan (opsional)' : 'Note (optional)'}
                </label>
                <input
                  id="operator-bypass-note"
                  type="text"
                  maxLength={100}
                  value={bypassNote}
                  onChange={(e) => setBypassNote(e.target.value)}
                  placeholder={bypassMethod === 'VOUCHER' ? 'Misal: VIP / Panitia / Sponsor' : 'Misal: Bayar tunai kasir'}
                  className="w-full px-3 py-2 rounded-xl border border-[#2B2B2B]/15 bg-white text-xs font-semibold focus:outline-none focus:border-[#425D9A]"
                />
              </div>

              {bypassError && (
                <p role="alert" className="p-2.5 rounded-xl bg-red-50 border border-red-300 text-red-700 text-xs font-bold flex items-center gap-1.5">
                  <AlertCircle className="w-3.5 h-3.5 shrink-0" />
                  <span>{bypassError}</span>
                </p>
              )}

              <button
                type="submit"
                disabled={bypassBusy || bypassPin.trim().length < 4}
                className="w-full py-3 rounded-xl bg-[#D12730] hover:bg-[#9d1b30] text-white text-xs font-black uppercase tracking-wide transition-colors cursor-pointer disabled:opacity-50"
              >
                {bypassBusy
                  ? (language === 'id' ? 'Memverifikasi…' : 'Verifying…')
                  : (language === 'id' ? 'Konfirmasi & Mulai Sesi Foto' : 'Confirm & Start Session')}
              </button>
            </form>
          </div>
        </div>
      )}

      {/* Cancel Confirmation Dialog */}
      <BoothCancelDialog
        isOpen={showCancelDialog}
        onKeepShooting={() => setShowCancelDialog(false)}
        onConfirmCancel={resetToIdle}
      />
    </div>
    </BoothTerminalGuard>
  );
}
