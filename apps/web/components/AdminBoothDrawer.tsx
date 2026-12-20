'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useLanguage } from './LanguageProvider';
import { useDialogFocus } from './useDialogFocus';
import { useConfirmation } from './ConfirmationDialog';
import {
  Settings, X, Camera, Printer, Clock, Layers, History, Check,
  AlertCircle, RefreshCw, Lock, ShieldCheck, ExternalLink, ChevronRight,
  CreditCard, Mail, QrCode
} from 'lucide-react';
import {
  getCurrentUser,
  loginUser,
  getPaymentReadiness,
  PaymentReadiness,
  getBoothSettings,
  updateBoothSettings,
  getBoothHistory,
  recordPrintJob,
  getEvents,
  EventItem,
  API_BASE,
  BoothSettingsData,
  BoothSessionHistoryItem,
  getAuthToken,
  getAuthedMediaUrl
} from '../lib/api';
import {
  subscribeQueueStatus,
  startQueueWorker,
  BoothUploadQueueStatus,
} from '../lib/photobooth/boothUploadQueue';
import {
  BrowserVideoDevice,
  listBrowserVideoDevices,
  getSavedCameraDeviceId,
  saveCameraDeviceId,
  pickPreferredBrowserCamera,
} from '../lib/photobooth/cameraSelector';

interface AdminBoothDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  onSettingsUpdated?: (newSettings: BoothSettingsData) => void;
}

export default function AdminBoothDrawer({
  isOpen,
  onClose,
  onSettingsUpdated,
}: AdminBoothDrawerProps) {
  const { language } = useLanguage();
  const words = (id: string, en: string) => language === 'id' ? id : en;
  const { alert: showAlert } = useConfirmation();
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(isOpen, dialogRef, onClose);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [staffEmail, setStaffEmail] = useState('');
  const [staffPassword, setStaffPassword] = useState('');
  const [authenticating, setAuthenticating] = useState(false);
  const [paymentReadiness, setPaymentReadiness] = useState<PaymentReadiness | null>(null);
  const [pinError, setPinError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'settings' | 'history'>('settings');
  const [settings, setSettings] = useState<BoothSettingsData>({
    mode: 'MODEL_1',
    captureDuration: 60,
    stylingDuration: 120,
    autoBurstInterval: 4,
    livePhotoDuration: 5,
    defaultLayout: '4-cut',
    defaultStyle: 'signature',
    cameraAdapter: 'opencv',
    printerName: null,
    printerCopies: 1,
    silentPrintEnabled: true,
    isPaid: false,
    price: 25000,
    paymentGateway: 'BOTH',
    dokuMode: 'sandbox',
  });

  const [history, setHistory] = useState<BoothSessionHistoryItem[]>([]);
  const [availableEvents, setAvailableEvents] = useState<EventItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);
  const [reprintingSessionId, setReprintingSessionId] = useState<string | null>(null);
  const [reprintFeedback, setReprintFeedback] = useState<string | null>(null);
  const [testPrinting, setTestPrinting] = useState(false);
  const [testPrintResult, setTestPrintResult] = useState<{ success: boolean; message: string } | null>(null);
  const [bridgeStatus, setBridgeStatus] = useState<{
    online: boolean;
    model?: string;
    adapter?: string;
    printerCount?: number;
  }>({ online: false });

  // Available OS printers discovered from hardware bridge
  const [discoveredPrinters, setDiscoveredPrinters] = useState<string[]>([]);
  const [detailedPrinters, setDetailedPrinters] = useState<{ name: string; is_online: boolean; status: string; is_default?: boolean }[]>([]);

  // Camera Management & Telemetry State
  const [cameraDevices, setCameraDevices] = useState<any[]>([]);
  const [browserCameras, setBrowserCameras] = useState<BrowserVideoDevice[]>([]);
  const [selectedBrowserCamId, setSelectedBrowserCamId] = useState<string>('');
  const [cameraScanning, setCameraScanning] = useState(false);
  const [cameraTesting, setCameraTesting] = useState(false);
  const [cameraTelemetry, setCameraTelemetry] = useState<any>(null);
  const [cameraTestResult, setCameraTestResult] = useState<{
    success: boolean;
    model?: string;
    resolution?: string;
    thumbnailBase64?: string;
    message?: string;
    hint?: string;
    isStandbySplash?: boolean;
  } | null>(null);

  const [queueStatus, setQueueStatus] = useState<BoothUploadQueueStatus>({
    total: 0, pending: 0, uploading: 0, completed: 0, failed: 0
  });

  useEffect(() => {
    if (!isOpen) return;
    const unsub = subscribeQueueStatus(setQueueStatus);
    return () => unsub();
  }, [isOpen]);

  const scanCameras = async () => {
    setCameraScanning(true);
    try {
      const [bridgeRes, webCams] = await Promise.all([
        fetch('http://127.0.0.1:8765/api/camera/devices').catch(() => null),
        listBrowserVideoDevices(),
      ]);
      setBrowserCameras(webCams);
      const savedId = getSavedCameraDeviceId();
      const preferred = pickPreferredBrowserCamera(webCams, savedId, settings.cameraAdapter);
      if (preferred && !savedId) {
        setSelectedBrowserCamId(preferred.deviceId);
      } else {
        setSelectedBrowserCamId(savedId);
      }

      if (bridgeRes && bridgeRes.ok) {
        const data = await bridgeRes.json();
        setCameraDevices(data.devices || []);
        if (data.active_adapter) {
          setCameraTelemetry(data.active_adapter);
          setBridgeStatus((prev) => ({
            ...prev,
            online: true,
            model: data.active_adapter.model || prev.model,
            adapter: data.active_adapter.adapter || prev.adapter,
          }));
        }
      }
    } catch (e) {
      console.warn('Could not scan camera devices from hardware bridge:', e);
    } finally {
      setCameraScanning(false);
    }
  };

  const handleSelectBrowserCamera = (deviceId: string) => {
    setSelectedBrowserCamId(deviceId);
    saveCameraDeviceId(deviceId);
    const chosen = browserCameras.find((c) => c.deviceId === deviceId);
    if (chosen?.isSony) {
      handleSwitchCameraAdapter('sony_alpha');
    }
  };

  const handleSwitchCameraAdapter = async (newAdapter: string) => {
    setSettings((prev) => ({ ...prev, cameraAdapter: newAdapter }));
    if (newAdapter === 'sony_alpha') {
      const sonyCam = browserCameras.find((c) => c.isSony);
      if (sonyCam) {
        setSelectedBrowserCamId(sonyCam.deviceId);
        saveCameraDeviceId(sonyCam.deviceId);
      }
    } else if (newAdapter === 'camlink_hdmi') {
      const hdmiCam = browserCameras.find((c) => /cam ?link|capture|hdmi|magewell|mirabox|usb video/i.test(c.label));
      if (hdmiCam) {
        setSelectedBrowserCamId(hdmiCam.deviceId);
        saveCameraDeviceId(hdmiCam.deviceId);
      }
    }
    try {
      const res = await fetch('http://127.0.0.1:8765/api/camera/switch', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ adapter: newAdapter }),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.active_adapter) {
          setCameraTelemetry(data.active_adapter);
          setBridgeStatus((prev) => ({
            ...prev,
            model: data.active_adapter.model,
            adapter: data.active_adapter.adapter,
          }));
        }
        await scanCameras();
      }
    } catch {}
  };

  const handleTestCameraShutter = async () => {
    setCameraTesting(true);
    setCameraTestResult(null);
    try {
      const res = await fetch('http://127.0.0.1:8765/api/camera/test', {
        method: 'POST',
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setCameraTestResult({
          success: true,
          model: data.model,
          resolution: `${data.width}x${data.height}`,
          thumbnailBase64: data.image_base64 || data.thumbnail_base64,
          isStandbySplash: Boolean(data.is_standby_splash),
          hint: data.hint || undefined,
          message: data.is_standby_splash
            ? 'Koneksi Sony USB terdeteksi, namun kamera masih menampilkan logo standby Imaging Edge (IEW).'
            : 'Jepretan uji berhasil ditangkap dari kamera fisik!',
        });
        if (data.telemetry) {
          setCameraTelemetry(data.telemetry);
        }
      } else {
        setCameraTestResult({
          success: false,
          model: data.model,
          hint: data.hint || undefined,
          message: data.error || data.detail || 'Kamera fisik tidak terdeteksi atau kabel USB terputus.',
        });
        if (data.telemetry) {
          setCameraTelemetry(data.telemetry);
        }
      }
    } catch {
      setCameraTestResult({
        success: false,
        message: 'Hardware Bridge (Port 8765) tidak terjangkau dari browser.',
      });
    } finally {
      setCameraTesting(false);
    }
  };

  useEffect(() => {
    if (!isOpen) { setIsAuthenticated(false); setPinError(null); return; }
    if (isOpen && isAuthenticated) {
      getPaymentReadiness().then(setPaymentReadiness).catch(() => setPaymentReadiness(null));
      // Fetch settings & available events
      getBoothSettings().then(setSettings).catch(() => {});
      getEvents().then((evs) => setAvailableEvents(Array.isArray(evs) ? evs : [])).catch(() => {});

      // Query hardware bridge for health, active camera & discovered printers
      fetch('http://127.0.0.1:8765/health')
        .then((res) => res.json())
        .then((data) => {
          setBridgeStatus({
            online: true,
            model: data?.camera?.model || 'Hardware Bridge Online',
            adapter: data?.camera?.adapter || 'opencv',
            printerCount: data?.printers?.count || 0,
          });
          if (data?.printers?.available) {
            setDiscoveredPrinters(data.printers.available);
          }
          if (data?.printers?.detailed) {
            setDetailedPrinters(data.printers.detailed);
          }
          if (data?.camera) {
            setCameraTelemetry(data.camera);
          }
        })
        .catch(() => {
          setBridgeStatus({ online: false });
        });

      scanCameras();
    }
  }, [isOpen, isAuthenticated]);

  const reprintBusyRef = useRef(false);
  const handleReprint = async (sessionId: string) => {
    if (reprintBusyRef.current) return;
    reprintBusyRef.current = true;
    setReprintingSessionId(sessionId);
    setReprintFeedback(null);
    try {
      const res = await recordPrintJob(sessionId, settings.printerCopies || 1);
      const remoteStripUrl = res.imageUrl
        ? getAuthedMediaUrl(res.imageUrl)
        : res.imagePath
        ? getAuthedMediaUrl(`/api/booth/session/${encodeURIComponent(sessionId)}/file/final/strip.png`)
        : '';
      if (!remoteStripUrl) throw new Error('Foto belum selesai tersimpan. Tunggu sebelum mencetak ulang.');
      const response = await fetch('http://127.0.0.1:8765/api/print/silent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          image_path: remoteStripUrl,
          copies: settings.printerCopies || 1,
          printer_name: settings.printerName || undefined,
          layout: res.printLayout || 'paper_a5',
          dry_run: false,
        }),
      });
      const result = await response.json().catch(() => ({}));
      if (!response.ok || !result.success || result.dry_run) {
        throw new Error(result.error || result.detail || 'Printer belum mengonfirmasi pekerjaan cetak. Periksa koneksi dan kertas.');
      }
      setReprintFeedback(`Permintaan cetak dikirim (${res.copies} salinan). Periksa hasil di printer.`);
      // Refresh history list
      const updated = await getBoothHistory();
      setHistory(updated);
      setTimeout(() => setReprintFeedback(null), 4000);
    } catch (err: any) {
      showAlert(err.message || 'Gagal mengirim perintah cetak ulang.');
    } finally {
      reprintBusyRef.current = false;
      setReprintingSessionId(null);
    }
  };

  const handleTestPrint = async () => {
    setTestPrinting(true);
    setTestPrintResult(null);
    try {
      const res = await fetch('http://127.0.0.1:8765/api/print/silent', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          copies: 1,
          printer_name: settings.printerName || undefined,
          layout: 'strip_2x6',
        }),
      });
      const data = await res.json().catch(() => ({}));
      if (res.ok && data.success) {
        setTestPrintResult({
          success: true,
          message: `Uji cetak berhasil terkirim ke printer '${data.printer_name}'!`,
        });
      } else {
        setTestPrintResult({
          success: false,
          message: data.error || data.detail || 'Spooler printer gagal merespons atau printer sedang offline.',
        });
      }
    } catch {
      setTestPrintResult({
        success: false,
        message: 'Hardware Bridge (Port 8765) tidak terjangkau dari browser.',
      });
    } finally {
      setTestPrinting(false);
      setTimeout(() => setTestPrintResult(null), 5000);
    }
  };

  useEffect(() => {
    if (isOpen && isAuthenticated && activeTab === 'history') {
      setLoadingHistory(true);
      getBoothHistory()
        .then((items) => {
          setHistory(items);
          setLoadingHistory(false);
        })
        .catch(() => {
          setPinError('Riwayat gagal dimuat. Periksa sesi login dan coba lagi.');
          setLoadingHistory(false);
        });
    }
  }, [isOpen, isAuthenticated, activeTab]);

  const handleStaffLogin = async (event: React.FormEvent) => {
    event.preventDefault();
    if (authenticating) return;
    setAuthenticating(true); setPinError(null);
    try {
      const result = await loginUser(staffEmail.trim(), staffPassword);
      if (result.user.role !== 'ADMIN') throw new Error('Gunakan akun petugas yang memiliki akses.');
      setIsAuthenticated(true); setStaffPassword('');
    } catch (error) { setPinError(error instanceof Error ? error.message : 'Belum dapat masuk. Coba kembali.'); }
    finally { setAuthenticating(false); }
  };
  useEffect(() => {
    if (!isOpen) { setStaffPassword(''); return; }
    getCurrentUser().then(user => setIsAuthenticated(user.role === 'ADMIN')).catch(() => setIsAuthenticated(false));
  }, [isOpen]);

  const handleSaveSettings = async () => {
    setSavingSettings(true);
    setSaveSuccess(false);
    try {
      const updated = await updateBoothSettings(settings);
      setSettings(updated);
      setSaveSuccess(true);
      onSettingsUpdated?.(updated);
      setTimeout(() => setSaveSuccess(false), 3000);
    } catch {
      showAlert('Gagal menyimpan pengaturan.');
    } finally {
      setSavingSettings(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="operator-panel-title" className="booth-admin-panel w-full max-w-2xl bg-white h-full shadow-2xl flex flex-col justify-between overflow-hidden animate-in slide-in-from-right duration-200">
        
        {/* Header */}
        <div className="p-4 border-b border-gray-200 flex items-center justify-between bg-[#223751] text-white">
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-[#5076AE]" />
            <div>
              <h2 id="operator-panel-title" className="text-sm font-bold tracking-tight">Admin & Operator Bilik Foto</h2>
              <p className="text-[10px] text-gray-300">Pengaturan Mode, Kamera, Printer & Riwayat</p>
            </div>
          </div>
          <button type="button"
            onClick={onClose}
            aria-label="Tutup panel operator"
            className="cam-icon-button p-1 rounded text-gray-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* PIN Security Gate */}
        {!isAuthenticated ? (
          <form onSubmit={handleStaffLogin} className="booth-staff-login flex-1 overflow-y-auto p-6 flex flex-col justify-center gap-5">
            <Lock size={32} aria-hidden="true" />
            <div><h3 className="text-2xl font-bold">{words('Masuk sebagai petugas', 'Staff sign in')}</h3><p className="mt-2 text-base text-slate-600">{words('Gunakan akun admin untuk mengatur bilik foto.', 'Use your staff account to manage the photo booth.')}</p></div>
            <label>Email<input type="email" autoComplete="username" required value={staffEmail} onChange={e => setStaffEmail(e.target.value)} /></label>
            <label>{words('Kata sandi', 'Password')}<input type="password" autoComplete="current-password" required value={staffPassword} onChange={e => setStaffPassword(e.target.value)} /></label>
            {pinError && <p role="alert" className="text-red-700">{pinError}</p>}
            <button type="submit" disabled={authenticating} className="bg-[#1E2D4D] text-white rounded-xl px-5 py-4 font-bold">{authenticating ? words('Memeriksa akun…', 'Checking account…') : words('Masuk ke panel', 'Sign in')}</button>
            <button type="button" onClick={onClose} className="underline underline-offset-4">{words('Kembali ke sesi foto', 'Back to photo session')}</button>
          </form>
        ) : (
          <>
            {/* Navigation Tabs */}
            <div className="flex border-b border-gray-200 bg-gray-50 text-xs font-bold">
              <button
                onClick={() => setActiveTab('settings')}
                className={`flex-1 py-3 text-center border-b-2 flex items-center justify-center gap-1.5 transition-colors ${
                  activeTab === 'settings'
                    ? 'border-[#223751] text-[#223751] bg-white'
                    : 'border-transparent text-gray-500 hover:text-gray-900'
                }`}
              >
                <Settings className="w-4 h-4" />
                <span>Pengaturan Bilik</span>
              </button>
              <button
                onClick={() => setActiveTab('history')}
                className={`flex-1 py-3 text-center border-b-2 flex items-center justify-center gap-1.5 transition-colors ${
                  activeTab === 'history'
                    ? 'border-[#223751] text-[#223751] bg-white'
                    : 'border-transparent text-gray-500 hover:text-gray-900'
                }`}
              >
                <History className="w-4 h-4" />
                <span>Riwayat Sesi</span>
              </button>
            </div>

            {/* TAB 1: SETTINGS */}
            {activeTab === 'settings' && (
              <div className="flex-1 overflow-y-auto p-5 space-y-5 text-xs text-[#223751]">
                {saveSuccess && (
                  <div className="p-3 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 font-bold flex items-center gap-2">
                    <Check className="w-4 h-4 text-emerald-600" />
                    <span>Pengaturan berhasil disimpan dan aktif langsung!</span>
                  </div>
                )}

                {/* Hardware Telemetry Banner */}
                <div className="p-3 bg-white rounded-md border border-gray-200 flex items-center justify-between shadow-2xs">
                  <div className="flex items-center gap-2">
                    <span className={`w-2.5 h-2.5 rounded-full ${bridgeStatus.online ? 'bg-emerald-500 animate-pulse' : 'bg-rose-500'}`} />
                    <div>
                      <span className="font-bold text-xs text-[#223751]">
                        {bridgeStatus.online ? 'Hardware Bridge Terhubung' : 'Hardware Bridge Terputus'}
                      </span>
                      <p className="text-[10px] text-gray-500">
                        {bridgeStatus.online
                          ? `Kamera: ${bridgeStatus.model} (${bridgeStatus.adapter}) · ${bridgeStatus.printerCount || 0} Printer`
                          : 'Port 8765 offline atau browser dibatasi'}
                      </p>
                    </div>
                  </div>
                  <span className="text-[10px] font-mono text-gray-400">ws://127.0.0.1:8765</span>
                </div>

                {/* 0. Acara Bilik Foto Aktif */}
                <div className="p-4 bg-gray-50 rounded-md border border-gray-200 space-y-2">
                  <label className="font-bold block text-sm text-[#223751]">
                    Acara Bilik Foto Aktif (Tujuan Sesi)
                  </label>
                  <p className="text-[10px] text-gray-500 leading-relaxed">
                    Sesi pemotretan bilik akan otomatis terhubung ke album acara yang dipilih di bawah ini.
                  </p>
                  <select
                    value={settings.activeEventSlug || 'powerplay-3'}
                    onChange={(e) => setSettings({ ...settings, activeEventSlug: e.target.value })}
                    className="w-full text-xs font-bold border border-gray-300 rounded p-2.5 bg-white text-[#223751] focus:ring-1 focus:ring-[#223751]"
                  >
                    {availableEvents.length > 0 ? (
                      availableEvents.map((ev) => (
                        <option key={ev.id} value={ev.slug}>
                          {ev.title} ({ev.slug})
                        </option>
                      ))
                    ) : (
                      <option value="powerplay-3">PowerPlay 3.0 (powerplay-3)</option>
                    )}
                  </select>
                </div>

                {/* 1. Mode Bilik Foto */}
                <div className="p-4 bg-gray-50 rounded-md border border-gray-200 space-y-3">
                  <span className="font-bold block text-sm text-[#223751]">
                    Mode Tangkapan Bilik Foto
                  </span>
                  <div className="grid grid-cols-2 gap-3">
                    <button
                      type="button"
                      onClick={() => setSettings({ ...settings, mode: 'MODEL_1' })}
                      className={`p-3 rounded border text-left flex flex-col justify-between transition-all ${
                        settings.mode === 'MODEL_1'
                          ? 'border-[#223751] bg-white shadow-xs ring-1 ring-[#223751]'
                          : 'border-gray-200 bg-white hover:border-gray-300'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-bold text-xs">Model 1: Burst</span>
                        {settings.mode === 'MODEL_1' && <Check className="w-3.5 h-3.5 text-[#5076AE]" />}
                      </div>
                      <p className="text-[10px] text-gray-500 leading-relaxed">
                        Foto sepuasnya selama waktu countdown, lalu kurasi & edit di akhir.
                      </p>
                    </button>

                    <button
                      type="button"
                      onClick={() => setSettings({ ...settings, mode: 'MODEL_2' })}
                      className={`p-3 rounded border text-left flex flex-col justify-between transition-all ${
                        settings.mode === 'MODEL_2'
                          ? 'border-[#223751] bg-white shadow-xs ring-1 ring-[#223751]'
                          : 'border-gray-200 bg-white hover:border-gray-300'
                      }`}
                    >
                      <div className="flex items-center justify-between mb-1">
                        <span className="font-bold text-xs">Model 2: Guided</span>
                        {settings.mode === 'MODEL_2' && <Check className="w-3.5 h-3.5 text-[#5076AE]" />}
                      </div>
                      <p className="text-[10px] text-gray-500 leading-relaxed">
                        Layout di awal, foto per slot dengan review & opsi retake instan.
                      </p>
                    </button>
                  </div>
                </div>

                {/* 2. Timer & Durasi Sesi */}
                <div className="p-4 bg-gray-50 rounded-md border border-gray-200 space-y-3">
                  <span className="font-bold block text-sm text-[#223751] flex items-center gap-1.5">
                    <Clock className="w-4 h-4 text-[#5076AE]" />
                    <span>Durasi Waktu Sesi (Detik)</span>
                  </span>

                  <div className="grid grid-cols-2 gap-3">
                    <div>
                      <label className="block text-[11px] font-bold text-gray-600 mb-1">
                        Waktu Berfoto (Phase 1)
                      </label>
                      <input
                        type="number"
                        min={15}
                        max={300}
                        value={settings.captureDuration}
                        onChange={(e) => setSettings({ ...settings, captureDuration: Number(e.target.value) })}
                        className="w-full p-2 border border-gray-300 rounded bg-white text-xs font-mono font-bold"
                      />
                    </div>
                    <div>
                      <label className="block text-[11px] font-bold text-gray-600 mb-1">
                        Waktu Desain (Phase 2)
                      </label>
                      <input
                        type="number"
                        min={30}
                        max={300}
                        value={settings.stylingDuration}
                        onChange={(e) => setSettings({ ...settings, stylingDuration: Number(e.target.value) })}
                        className="w-full p-2 border border-gray-300 rounded bg-white text-xs font-mono font-bold"
                      />
                    </div>
                  </div>

                  <div className="pt-2 border-t border-gray-200 space-y-2">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <label className="block text-[11px] font-bold text-[#223751]">
                          Durasi Live Photo &amp; Countdown (Detik)
                        </label>
                        <p className="text-[10px] text-gray-500">
                          Rekaman Live Photo diambil otomatis selama countdown (default 5 detik).
                        </p>
                      </div>
                      <input
                        type="number"
                        min={2}
                        max={10}
                        value={settings.livePhotoDuration ?? 5}
                        onChange={(e) =>
                          setSettings({
                            ...settings,
                            livePhotoDuration: Math.max(2, Math.min(10, Number(e.target.value) || 5)),
                          })
                        }
                        className="w-16 p-1.5 border border-gray-300 rounded bg-white text-xs font-mono font-bold text-center"
                      />
                    </div>
                    <div className="flex items-center gap-1.5 flex-wrap">
                      {[3, 5, 7, 10].map((sec) => (
                        <button
                          key={sec}
                          type="button"
                          onClick={() => setSettings({ ...settings, livePhotoDuration: sec })}
                          className={`px-2.5 py-1 rounded text-[10px] font-bold border transition-colors ${
                            (settings.livePhotoDuration ?? 5) === sec
                              ? 'bg-[#84254F] text-white border-[#84254F]'
                              : 'bg-white text-[#223751] border-gray-300 hover:bg-gray-100'
                          }`}
                        >
                          {sec}s{sec === 5 ? ' (Default)' : ''}
                        </button>
                      ))}
                    </div>
                  </div>
                </div>

                {/* 3. Konfigurasi Kamera Eksternal (DSLR / Mirrorless / Webcam) */}
                <div className="p-4 bg-gray-50 rounded-xl border border-gray-200 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold block text-sm text-[#223751] flex items-center gap-1.5">
                      <Camera className="w-4 h-4 text-[#5076AE]" />
                      <span>Kamera Eksternal (DSLR / Mirrorless)</span>
                    </span>
                    <button
                      type="button"
                      onClick={scanCameras}
                      disabled={cameraScanning}
                      className="text-[10px] font-bold text-[#5076AE] hover:text-[#223751] flex items-center gap-1 px-2 py-1 rounded bg-white border border-gray-300 shadow-2xs disabled:opacity-50"
                    >
                      <RefreshCw className={`w-3 h-3 ${cameraScanning ? 'animate-spin' : ''}`} />
                      <span>{cameraScanning ? 'Memindai…' : 'Pindai Perangkat'}</span>
                    </button>
                  </div>

                  {/* Detected Hardware & USB Devices Summary */}
                  {cameraDevices.filter((d) => d.id?.startsWith('usb_') || d.id?.startsWith('device:') || d.id?.startsWith('physical_')).length > 0 && (
                    <div className="space-y-1.5">
                      <span className="block text-[10px] font-bold uppercase tracking-wider text-gray-500">
                        Perangkat Kamera Terdeteksi di Sistem
                      </span>
                      <div className="space-y-1.5">
                        {cameraDevices
                          .filter((d) => d.id?.startsWith('usb_') || d.id?.startsWith('device:') || d.id?.startsWith('physical_'))
                          .map((dev) => (
                            <div
                              key={dev.id}
                              className={`p-2 rounded-lg border text-[11px] flex items-center justify-between gap-2 ${
                                dev.status === 'WRONG_USB_MODE'
                                  ? 'bg-amber-50 border-amber-300 text-amber-900'
                                  : dev.is_active
                                    ? 'bg-emerald-50 border-emerald-400 text-emerald-950'
                                    : 'bg-white border-gray-200 text-[#223751]'
                              }`}
                            >
                              <div className="min-w-0">
                                <span className="font-bold block truncate">{dev.name}</span>
                                <span className="text-[10px] opacity-75 block truncate">{dev.protocol}</span>
                              </div>
                              <div className="flex items-center gap-1.5 shrink-0">
                                <span className={`px-1.5 py-0.5 rounded text-[9px] font-mono font-bold uppercase ${
                                  dev.status === 'WRONG_USB_MODE'
                                    ? 'bg-amber-200 text-amber-900'
                                    : dev.is_active
                                      ? 'bg-emerald-600 text-white'
                                      : 'bg-gray-100 text-gray-700'
                                }`}>
                                  {dev.status === 'WRONG_USB_MODE' ? 'Ubah ke PC Remote' : dev.is_active ? 'Aktif' : 'Siap'}
                                </span>
                                {dev.id.startsWith('device:') && !dev.is_active && (
                                  <button
                                    type="button"
                                    onClick={() => handleSwitchCameraAdapter(dev.adapter)}
                                    className="px-2 py-0.5 rounded bg-[#223751] text-white text-[10px] font-bold hover:bg-[#16223C]"
                                  >
                                    Pilih
                                  </button>
                                )}
                              </div>
                            </div>
                          ))}
                      </div>
                    </div>
                  )}

                  {/* Browser Live Video Source Selector (syncs directly with /photobooth) */}
                  {browserCameras.length > 0 && (
                    <div>
                      <label className="block text-[11px] font-bold text-gray-700 mb-1">
                        Sumber Video Layar Photobooth (Browser UVC / Imaging Edge)
                      </label>
                      <select
                        value={selectedBrowserCamId}
                        onChange={(e) => handleSelectBrowserCamera(e.target.value)}
                        className="w-full p-2.5 border border-gray-300 rounded-lg bg-white text-xs font-bold text-[#223751] shadow-2xs focus:ring-1 focus:ring-[#223751]"
                      >
                        <option value="">Otomatis (Prioritaskan Sony / Kamera Eksternal)</option>
                        {browserCameras.map((cam) => (
                          <option key={cam.deviceId} value={cam.deviceId}>
                            {cam.isSony ? '🟠 ' : cam.isExternal ? '📷 ' : '💻 '}
                            {cam.label}
                          </option>
                        ))}
                      </select>
                      <p className="mt-1 text-[10px] text-gray-500 leading-tight">
                        Pilih <strong>Sony Camera (Imaging Edge)</strong> atau HDMI Capture Card untuk langsung memakai kamera eksternal di layar foto.
                      </p>
                    </div>
                  )}

                  {/* Brand & Adapter Selector */}
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      Pilihan Driver & Merk Kamera
                    </label>
                    <select
                      value={settings.cameraAdapter || 'opencv'}
                      onChange={(e) => handleSwitchCameraAdapter(e.target.value)}
                      className="w-full p-2.5 border border-gray-300 rounded-lg bg-white text-xs font-bold text-[#223751] shadow-2xs focus:ring-1 focus:ring-[#223751]"
                    >
                      <option value="auto">⚡ Otomatis (Auto-Detect DSLR / Mirrorless / CamLink)</option>
                      <option value="canon_edsdk">🔴 Canon EOS DSLR & Mirrorless (EDSDK / PTP)</option>
                      <option value="nikon_ptp">🟡 Nikon DSLR & Z-Series (PTP / libgphoto2)</option>
                      <option value="sony_alpha">🟠 Sony Alpha & ZV (PC Remote USB / Imaging Edge Webcam)</option>
                      <option value="fujifilm_ptp">🟢 Fujifilm X-Series (USB Tether / X Webcam)</option>
                      <option value="lumix_ptp">🔵 Panasonic Lumix (Lumix Tether / PTP)</option>
                      <option value="camlink_hdmi">💎 Universal HDMI CamLink (Clean HDMI Semua Merk)</option>
                      <option value="opencv_webcam">📷 DirectShow / MSMF Webcam UVC (Logitech Brio, C920, OBS)</option>
                      <option value="synthetic_simulator">🧪 Simulator Kiosk Studio (Synthetic Generator)</option>
                    </select>
                    <p className="mt-1 text-[10px] text-gray-500 leading-tight">
                      Mendukung koneksi Sony PC Remote + Imaging Edge Webcam, USB Tether PTP, Clean HDMI Capture Card, dan DirectShow Webcam.
                    </p>
                  </div>

                  {/* Live Telemetry Card */}
                  <div className="p-2.5 rounded-lg bg-white border border-gray-200 text-[11px] space-y-1.5 shadow-2xs">
                    <div className="flex items-center justify-between">
                      <span className="text-gray-500 font-medium">Model Aktif:</span>
                      <span className="font-bold text-[#223751] truncate max-w-[240px]">
                        {cameraTelemetry?.model || bridgeStatus.model || 'Synthetic Simulator'}
                      </span>
                    </div>
                    <div className="grid grid-cols-3 gap-2 pt-1 border-t border-gray-100 text-[10px]">
                      <div>
                        <span className="text-gray-400 block">Status:</span>
                        <span className={`font-bold ${cameraTelemetry?.connected ? 'text-emerald-700' : 'text-rose-600'}`}>
                          {cameraTelemetry?.connected ? '● Terhubung / Siap' : '○ Terputus'}
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-400 block">Mode USB:</span>
                        <span className="font-bold text-gray-700 font-mono">
                          {cameraTelemetry?.usb_mode || (cameraTelemetry?.battery_pct ? `${cameraTelemetry.battery_pct}%` : 'AC / USB')}
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-400 block">Frame Rate:</span>
                        <span className="font-bold text-gray-700 font-mono">
                          {cameraTelemetry?.fps ? `${cameraTelemetry.fps} FPS` : (cameraTelemetry?.connected ? '30 FPS' : '0 FPS')}
                        </span>
                      </div>
                    </div>
                    {(cameraTelemetry?.hint || cameraTelemetry?.error) && (
                      <div className="mt-2 p-2 rounded bg-amber-50 border border-amber-300 text-amber-900 text-[10px] leading-snug">
                        <strong>Info Sony / Kamera:</strong> {cameraTelemetry?.hint || cameraTelemetry?.error}
                      </div>
                    )}
                  </div>

                  {/* Test Shutter Button & Result Preview */}
                  <div className="pt-1">
                    <button
                      type="button"
                      onClick={handleTestCameraShutter}
                      disabled={cameraTesting}
                      className="w-full py-2 px-3 border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold rounded-lg text-xs flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50 shadow-2xs"
                    >
                      {cameraTesting ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Menjepret Uji Shutter…</span>
                        </>
                      ) : (
                        <>
                          <Camera className="w-3.5 h-3.5" />
                          <span>Uji Jepret Kamera (Test Shutter Capture)</span>
                        </>
                      )}
                    </button>

                    {cameraTestResult && (
                      <div className={`mt-2 p-2.5 rounded-lg border text-xs ${
                        !cameraTestResult.success
                          ? 'bg-rose-50 border-rose-300 text-rose-800'
                          : cameraTestResult.isStandbySplash
                            ? 'bg-amber-50 border-amber-300 text-amber-950'
                            : 'bg-emerald-50 border-emerald-300 text-emerald-900'
                      }`}>
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-bold">
                            {!cameraTestResult.success
                              ? '✗ Jepretan Gagal'
                              : cameraTestResult.isStandbySplash
                                ? '⚠ Logo Standby Sony IEW Terdeteksi'
                                : '✓ Jepretan Berhasil'}
                          </span>
                          {cameraTestResult.resolution && (
                            <span className="font-mono text-[10px] text-gray-500">
                              {cameraTestResult.resolution}
                            </span>
                          )}
                        </div>
                        {cameraTestResult.thumbnailBase64 && (
                          <div className="mt-1.5 rounded overflow-hidden border border-gray-300 max-h-36 bg-black flex items-center justify-center">
                            <img
                              src={cameraTestResult.thumbnailBase64}
                              alt="Camera Test Thumbnail"
                              className="max-h-36 w-auto object-contain"
                            />
                          </div>
                        )}
                        <p className="mt-1 text-[10px] opacity-90 leading-tight font-medium">
                          {cameraTestResult.message}
                        </p>
                        {cameraTestResult.hint && (
                          <p className="mt-1.5 p-1.5 rounded bg-white/70 border border-amber-300 text-[10px] text-amber-950 leading-snug">
                            💡 {cameraTestResult.hint}
                          </p>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* 4. Konfigurasi Printer & Cetak Fisik */}
                <div className="p-4 bg-gray-50 rounded-md border border-gray-200 space-y-3">
                  <span className="font-bold block text-sm text-[#223751] flex items-center gap-1.5">
                    <Printer className="w-4 h-4 text-[#5076AE]" />
                    <span>Pengaturan Printer Termal</span>
                  </span>

                  <div>
                    <label className="block text-[11px] font-bold text-gray-600 mb-1">
                      Target Printer Spooler
                    </label>
                    <select
                      value={settings.printerName || ''}
                      onChange={(e) => setSettings({ ...settings, printerName: e.target.value || null })}
                      className="w-full p-2 border border-gray-300 rounded bg-white text-xs font-medium"
                    >
                      <option value="">Default OS Spooler (Otomatis)</option>
                      {detailedPrinters.length > 0 ? (
                        detailedPrinters.map((p) => (
                          <option key={p.name} value={p.name}>
                            {p.name} {p.is_online ? '(● Online / Siap)' : '(○ Offline)'}
                          </option>
                        ))
                      ) : (
                        discoveredPrinters.map((p) => (
                          <option key={p} value={p}>{p}</option>
                        ))
                      )}
                    </select>
                    {discoveredPrinters.length === 0 && (
                      <p className="mt-1 text-[10px] text-amber-700 font-semibold">
                        Tidak ada printer terpasang di sistem operasi Windows.
                      </p>
                    )}
                  </div>

                  <div className="grid grid-cols-2 gap-3 pt-1">
                    <div>
                      <label className="block text-[11px] font-bold text-gray-600 mb-1">
                        Jumlah Salinan (Copies)
                      </label>
                      <input
                        type="number"
                        min={1}
                        max={5}
                        value={settings.printerCopies}
                        onChange={(e) => setSettings({ ...settings, printerCopies: Number(e.target.value) })}
                        className="w-full p-2 border border-gray-300 rounded bg-white text-xs font-mono font-bold"
                      />
                    </div>
                    <div className="flex flex-col justify-end">
                      <label className="flex items-center gap-2 cursor-pointer pb-2">
                        <input
                          type="checkbox"
                          checked={settings.silentPrintEnabled}
                          onChange={(e) => setSettings({ ...settings, silentPrintEnabled: e.target.checked })}
                          className="w-4 h-4 accent-[#223751]"
                        />
                        <span className="text-[11px] font-bold text-gray-700">Cetak Senyap</span>
                      </label>
                    </div>
                  </div>

                  <div className="pt-2">
                    <button
                      type="button"
                      onClick={handleTestPrint}
                      disabled={testPrinting}
                      className="w-full py-2 px-3 border border-indigo-200 bg-indigo-50 hover:bg-indigo-100 text-indigo-700 font-bold rounded text-xs flex items-center justify-center gap-1.5 transition-colors disabled:opacity-50"
                    >
                      {testPrinting ? (
                        <>
                          <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                          <span>Menguji Spooler…</span>
                        </>
                      ) : (
                        <>
                          <Printer className="w-3.5 h-3.5" />
                          <span>Uji Cetak Spooler (Test Print)</span>
                        </>
                      )}
                    </button>
                    {testPrintResult && (
                      <p className={`mt-1.5 text-[10px] font-bold ${testPrintResult.success ? 'text-emerald-700' : 'text-red-600'}`}>
                        {testPrintResult.message}
                      </p>
                    )}
                  </div>
                </div>

                {/* 5. Konfigurasi Pembayaran / Sesi Berbayar */}
                <div className="p-4 bg-gray-50 rounded-xl border border-gray-200 space-y-3.5">
                  <div className="flex items-center justify-between">
                    <span className="font-bold block text-sm text-[#223751] flex items-center gap-1.5">
                      <CreditCard className="w-4 h-4 text-[#5076AE]" />
                      <span>Pembayaran Sesi</span>
                    </span>
                    <span className="px-2 py-0.5 rounded text-[10px] font-bold bg-amber-100 text-amber-800 border border-amber-300">
                      {paymentReadiness?.mode === 'production' ? 'Live' : 'Sandbox Mode'}
                    </span>
                  </div>

                  {/* Mode Pembayaran: Gratis vs Berbayar */}
                  <div className="p-3 bg-white rounded-lg border border-gray-200 space-y-3">
                    <label className="flex items-center justify-between cursor-pointer">
                      <div>
                        <span className="block text-xs font-bold text-[#223751]">Sesi berbayar</span>
                        <p className="text-[10px] text-gray-500">
                          {settings.isPaid
                            ? 'Pengunjung membayar sebelum memulai sesi foto.'
                            : 'Gratis: pengunjung dapat langsung berfoto.'}
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={Boolean(settings.isPaid)}
                        onChange={(e) => setSettings({ ...settings, isPaid: e.target.checked })}
                        className="w-5 h-5 accent-[#223751] rounded cursor-pointer"
                      />
                    </label>

                    {settings.isPaid && (
                      <div className="pt-2.5 border-t border-gray-100 space-y-3">
                        <div>
                          <label className="block text-[11px] font-bold text-gray-700 mb-1">
                            Tarif per Sesi Foto (Rupiah)
                          </label>
                          <div className="relative">
                            <span className="absolute left-2.5 top-2 text-xs font-bold text-gray-400">Rp</span>
                            <input
                              type="number"
                              min={1000}
                              step={500}
                              value={settings.price || 25000}
                              onChange={(e) => setSettings({ ...settings, price: Number(e.target.value) })}
                              className="w-full pl-9 pr-3 py-1.5 border border-gray-300 rounded bg-white text-xs font-mono font-bold text-[#223751]"
                            />
                          </div>
                        </div>

                        <div className="rounded-xl border border-slate-200 bg-[#F3F7FC] p-3.5 space-y-1.5 text-xs" aria-live="polite">
                          <div className="flex items-center justify-between">
                            <p className="font-bold text-[#223751]">
                              {paymentReadiness?.mode === 'production' ? 'Pembayaran Live (Produksi)' : 'Pembayaran Uji (Sandbox)'}
                            </p>
                            <span className={`px-1.5 py-0.5 rounded text-[10px] font-bold ${paymentReadiness?.ready ? 'bg-emerald-100 text-emerald-800' : 'bg-red-100 text-red-700'}`}>
                              {paymentReadiness?.ready ? 'Siap' : 'Belum Lengkap'}
                            </span>
                          </div>
                          <p className="text-[11px] text-slate-600">
                            {paymentReadiness?.ready
                              ? 'Konfigurasi pembayaran siap (ditetapkan developer melalui .env server).'
                              : (paymentReadiness?.missing?.[0] || 'Konfigurasi pembayaran belum lengkap.')}
                          </p>
                        </div>
                      </div>
                    )}
                  </div>
                </div>

              </div>
            )}

            {/* TAB 2: SESSION HISTORY */}
            {activeTab === 'history' && (
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {/* Background Upload Queue Monitor */}
                <div className="p-3 bg-white rounded-lg border border-[#2B2B2B]/20 flex items-center justify-between gap-3 text-xs shadow-2xs">
                  <div>
                    <div className="flex items-center gap-1.5 font-black text-[#1E2D4D]">
                      <span className={`w-2.5 h-2.5 rounded-full ${queueStatus.uploading > 0 ? 'bg-amber-400 animate-ping' : queueStatus.pending > 0 ? 'bg-amber-500' : 'bg-emerald-500'}`} />
                      <span>Antrean Unggah Latar (Venue Wi-Fi)</span>
                    </div>
                    <p className="text-[11px] font-bold text-gray-500 mt-0.5">
                      {queueStatus.uploading > 0 ? `${queueStatus.uploading} sedang diunggah · ` : ''}
                      {queueStatus.pending} antrean tertunda · {queueStatus.completed} berhasil tersimpan
                      {queueStatus.failed > 0 ? ` · ${queueStatus.failed} gagal` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => startQueueWorker()}
                    className="px-2.5 py-1.5 rounded-md bg-[#425D9A] text-white text-[11px] font-black uppercase tracking-wider hover:bg-[#16223C] transition-colors shrink-0"
                  >
                    Sinkronkan
                  </button>
                </div>

                {reprintFeedback && (
                  <div className="p-2.5 rounded bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold flex items-center gap-1.5 animate-in fade-in">
                    <Check className="w-3.5 h-3.5 text-emerald-600 shrink-0" />
                    <span>{reprintFeedback}</span>
                  </div>
                )}

                <div className="flex items-center justify-between pb-2 border-b border-gray-200">
                  <span className="text-xs font-bold text-gray-600">
                    Total {history.length} Sesi Berfoto
                  </span>
                  <button
                    onClick={() => {
                      setLoadingHistory(true);
                      getBoothHistory().then((h) => { setHistory(h); setLoadingHistory(false); });
                    }}
                    className="p-1 rounded hover:bg-gray-100 text-gray-600 text-xs flex items-center gap-1"
                  >
                    <RefreshCw className={`w-3.5 h-3.5 ${loadingHistory ? 'animate-spin' : ''}`} />
                    <span>Muat Ulang</span>
                  </button>
                </div>

                {history.length === 0 ? (
                  <div className="py-12 text-center text-gray-400">
                    <Camera className="w-8 h-8 mx-auto mb-2 opacity-50" />
                    <p className="text-xs">Belum ada riwayat sesi berfoto.</p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {history.map((item) => (
                      <div
                        key={item.id}
                        className="p-3 bg-white border border-gray-200 rounded-md shadow-2xs flex items-center gap-3 text-xs"
                      >
                        <div className="w-10 h-16 bg-[#223751]/10 rounded border border-gray-200 overflow-hidden shrink-0 flex items-center justify-center">
                          {item.thumbnailUrl ? (
                            <img
                              src={
                                item.thumbnailUrl.startsWith('http')
                                  ? item.thumbnailUrl
                                  : `${API_BASE}${item.thumbnailUrl}${getAuthToken() ? `?auth_token=${encodeURIComponent(getAuthToken()!)}` : ''}`
                              }
                              alt="Strip"
                              className="w-full h-full object-cover object-top"
                              onError={(e: any) => {
                                e.currentTarget.style.display = 'none';
                              }}
                            />
                          ) : (
                            <Camera aria-label="Pratinjau tidak tersedia" className="w-5 h-5 text-gray-400" />
                          )}
                        </div>

                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between">
                            <span className="font-mono font-bold text-[11px] text-[#223751] truncate">
                              {item.sessionId}
                            </span>
                            <span className="text-[10px] text-gray-400">
                              {new Date(item.createdAt).toLocaleTimeString('id-ID', { hour: '2-digit', minute: '2-digit' })}
                            </span>
                          </div>

                          <p className="text-[10px] text-gray-500 mt-0.5">
                            Mode: <span className="font-bold text-[#223751]">{item.mode}</span> · {item.layout}
                          </p>

                          {item.lead && (
                            <p className="text-[10px] text-emerald-700 font-bold mt-0.5 truncate">
                              👤 {item.lead.name} ({item.lead.phone})
                            </p>
                          )}
                        </div>

                        <div className="flex flex-col items-end gap-1.5 shrink-0">
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                            item.printCount > 0 ? 'bg-indigo-100 text-indigo-700' : 'bg-gray-100 text-gray-600'
                          }`}>
                            🖨️ {item.printCount} Cetak
                          </span>
                          <button
                            type="button"
                            onClick={() => handleReprint(item.sessionId)}
                            disabled={reprintingSessionId === item.sessionId}
                            className="px-2 py-1 bg-[#223751] hover:bg-[#16223C] text-white text-[10px] font-bold rounded flex items-center gap-1 transition-colors disabled:opacity-50"
                            title="Otorisasi cetak ulang sesi ini"
                          >
                            {reprintingSessionId === item.sessionId ? (
                              <RefreshCw className="w-3 h-3 animate-spin" />
                            ) : (
                              <Printer className="w-3 h-3" />
                            )}
                            <span>Cetak Ulang</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* Bottom Actions for Settings */}
            {activeTab === 'settings' && (
              <div className="p-4 border-t border-gray-200 bg-gray-50 flex items-center justify-end gap-3">
                <button
                  type="button"
                  onClick={onClose}
                  className="px-4 py-2 rounded border border-gray-300 text-xs font-bold text-gray-700 hover:bg-gray-100 transition-colors"
                >
                  Batal
                </button>
                <button
                  type="button"
                  onClick={handleSaveSettings}
                  disabled={savingSettings}
                  className="px-5 py-2 rounded bg-[#223751] text-white text-xs font-bold hover:bg-[#16223C] transition-colors flex items-center gap-1.5"
                >
                  {savingSettings ? (
                    <>
                      <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                      <span>Menyimpan…</span>
                    </>
                  ) : (
                    <>
                      <Check className="w-3.5 h-3.5" />
                      <span>Terapkan Pengaturan</span>
                    </>
                  )}
                </button>
              </div>
            )}
          </>
        )}
      </div>
    </div>
  );
}

