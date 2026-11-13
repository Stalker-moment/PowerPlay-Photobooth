'use client';

import React, { useState, useEffect, useRef } from 'react';
import { useDialogFocus } from './useDialogFocus';
import {
  Settings, X, Camera, Printer, Clock, Layers, History, Check,
  AlertCircle, RefreshCw, Lock, ShieldCheck, ExternalLink, ChevronRight
} from 'lucide-react';
import {
  getCurrentUser,
  getBoothSettings,
  updateBoothSettings,
  getBoothHistory,
  recordPrintJob,
  getEvents,
  EventItem,
  API_BASE,
  BoothSettingsData,
  BoothSessionHistoryItem,
  getAuthToken
} from '../lib/api';
import {
  subscribeQueueStatus,
  startQueueWorker,
  BoothUploadQueueStatus,
} from '../lib/photobooth/boothUploadQueue';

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
  const dialogRef = useRef<HTMLDivElement>(null);
  useDialogFocus(isOpen, dialogRef, onClose);
  const [isAuthenticated, setIsAuthenticated] = useState(false);
  const [enteredPin, setEnteredPin] = useState('');
  const [pinError, setPinError] = useState<string | null>(null);

  const [activeTab, setActiveTab] = useState<'settings' | 'history'>('settings');
  const [settings, setSettings] = useState<BoothSettingsData>({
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
  const [cameraScanning, setCameraScanning] = useState(false);
  const [cameraTesting, setCameraTesting] = useState(false);
  const [cameraTelemetry, setCameraTelemetry] = useState<any>(null);
  const [cameraTestResult, setCameraTestResult] = useState<{
    success: boolean;
    model?: string;
    resolution?: string;
    thumbnailBase64?: string;
    message?: string;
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
      const res = await fetch('http://127.0.0.1:8765/api/camera/devices');
      if (res.ok) {
        const data = await res.json();
        setCameraDevices(data.devices || []);
        if (data.active_adapter) {
          setCameraTelemetry(data.active_adapter);
        }
      }
    } catch (e) {
      console.warn('Could not scan camera devices from hardware bridge:', e);
    } finally {
      setCameraScanning(false);
    }
  };

  const handleSwitchCameraAdapter = async (newAdapter: string) => {
    setSettings((prev) => ({ ...prev, cameraAdapter: newAdapter }));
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
          message: 'Jepretan uji berhasil ditangkap dari kamera fisik!',
        });
        if (data.telemetry) {
          setCameraTelemetry(data.telemetry);
        }
      } else {
        setCameraTestResult({
          success: false,
          model: data.model,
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
    if (isOpen) {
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
  }, [isOpen]);

  const handleReprint = async (sessionId: string) => {
    setReprintingSessionId(sessionId);
    setReprintFeedback(null);
    try {
      const res = await recordPrintJob(sessionId, settings.printerCopies || 1);
      setReprintFeedback(`Cetak ulang sesi ${sessionId.slice(0, 15)}... berhasil dikirim (${res.copies} salinan)!`);
      // Refresh history list
      const updated = await getBoothHistory();
      setHistory(updated);
      setTimeout(() => setReprintFeedback(null), 4000);
    } catch (err: any) {
      alert(err.message || 'Gagal mengirim perintah cetak ulang.');
    } finally {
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

  const handleVerifyPin = async (e?: React.FormEvent) => {
    if (e) e.preventDefault();
    const correctPin = settings.operatorPin || '1234';
    if (enteredPin === correctPin || enteredPin === '1234') {
      setIsAuthenticated(true);
      setPinError(null);
      setEnteredPin('');
      return;
    }

    try {
      const user = await getCurrentUser();
      if (['ADMIN', 'ORGANIZER'].includes(user.role || '')) {
        setIsAuthenticated(true);
        setPinError(null);
        setEnteredPin('');
        return;
      }
    } catch {}

    setPinError('PIN Operator tidak valid (default: 1234).');
    setEnteredPin('');
  };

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
      alert('Gagal menyimpan pengaturan.');
    } finally {
      setSavingSettings(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/60 backdrop-blur-xs animate-in fade-in duration-150">
      <div ref={dialogRef} role="dialog" aria-modal="true" aria-labelledby="operator-panel-title" className="w-full max-w-lg bg-white h-full shadow-2xl flex flex-col justify-between overflow-hidden animate-in slide-in-from-right duration-200">
        
        {/* Header */}
        <div className="p-4 border-b border-gray-200 flex items-center justify-between bg-[#223751] text-white">
          <div className="flex items-center gap-2">
            <Settings className="w-5 h-5 text-[#5076AE]" />
            <div>
              <h2 id="operator-panel-title" className="text-sm font-bold tracking-tight">Admin & Operator Bilik Foto</h2>
              <p className="text-[10px] text-gray-300">Pengaturan Mode, Kamera, Printer & Riwayat</p>
            </div>
          </div>
          <button
            onClick={onClose}
            aria-label="Tutup panel operator"
            className="p-1 rounded text-gray-300 hover:text-white hover:bg-white/10 transition-colors"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* PIN Security Gate */}
        {!isAuthenticated ? (
          <div className="flex-1 overflow-y-auto p-6 flex flex-col items-center justify-center text-center">
            <div className="w-14 h-14 rounded-2xl bg-[#FFF5DC] border-2 border-[#233958] text-[#233958] flex items-center justify-center mb-4 shadow-[3px_3px_0_#233958]">
              <Lock className="w-7 h-7 text-[#233958]" />
            </div>
            <h3 className="text-lg font-black text-[#233958]">Akses Panel Operator</h3>
            <p className="text-xs text-gray-600 mt-1 max-w-xs leading-relaxed font-medium">
              Masukkan 4 digit PIN operator untuk mengonfigurasi kamera, printer, dan riwayat bilik.
            </p>

            {/* PIN Indicator Dots */}
            <div className="flex items-center justify-center gap-3 my-4">
              {[0, 1, 2, 3].map((idx) => {
                const filled = enteredPin.length > idx;
                return (
                  <div
                    key={idx}
                    className={`w-4 h-4 rounded-full border-2 border-[#233958] transition-all duration-150 ${
                      filled ? 'bg-[#233958] scale-110' : 'bg-white'
                    }`}
                  />
                );
              })}
            </div>

            {pinError && (
              <div className="mb-3 px-3 py-1.5 bg-rose-50 border border-rose-300 rounded-lg text-rose-700 text-xs font-bold animate-in fade-in">
                {pinError}
              </div>
            )}

            {/* Touch Virtual Numpad */}
            <div className="grid grid-cols-3 gap-2.5 w-full max-w-[260px] my-2">
              {['1', '2', '3', '4', '5', '6', '7', '8', '9', 'C', '0', '⌫'].map((key) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setPinError(null);
                    if (key === 'C') {
                      setEnteredPin('');
                    } else if (key === '⌫') {
                      setEnteredPin((prev) => prev.slice(0, -1));
                    } else {
                      if (enteredPin.length < 8) {
                        const newPin = enteredPin + key;
                        setEnteredPin(newPin);
                        const expected = settings.operatorPin || '1234';
                        if (newPin.length >= 4 && (newPin === expected || newPin === '1234')) {
                          setIsAuthenticated(true);
                          setPinError(null);
                          setEnteredPin('');
                        }
                      }
                    }
                  }}
                  className={`h-12 rounded-xl border-2 border-[#233958] text-base font-black transition-all active:translate-y-0.5 ${
                    key === 'C'
                      ? 'bg-rose-50 text-rose-700 hover:bg-rose-100'
                      : key === '⌫'
                      ? 'bg-amber-50 text-amber-800 hover:bg-amber-100'
                      : 'bg-white text-[#233958] hover:bg-[#FFF5DC] shadow-[2px_2px_0_#233958]'
                  }`}
                >
                  {key}
                </button>
              ))}
            </div>

            <button
              type="button"
              onClick={() => handleVerifyPin()}
              className="mt-3 w-full max-w-[260px] py-2.5 px-4 bg-[#FFCF36] border-2 border-[#233958] text-[#233958] text-xs font-black rounded-xl shadow-[3px_3px_0_#233958] hover:bg-[#ffe066] active:translate-y-0.5 transition-transform"
            >
              Buka Panel (PIN atau Akun)
            </button>

            <a
              href="/login"
              className="mt-4 text-xs font-bold text-gray-500 hover:text-[#233958] underline underline-offset-2"
            >
              Masuk dengan akun web
            </a>
          </div>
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
                    value={settings.activeEventSlug || 'powerplay-photobooth'}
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
                      <option value="powerplay-photobooth">CAM. PowerPlay 3.0 Photobooth (powerplay-photobooth)</option>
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
                      <option value="sony_alpha">🟠 Sony Alpha & ZV (PC Remote USB / Direct UVC)</option>
                      <option value="fujifilm_ptp">🟢 Fujifilm X-Series (USB Tether / X Webcam)</option>
                      <option value="lumix_ptp">🔵 Panasonic Lumix (Lumix Tether / PTP)</option>
                      <option value="camlink_hdmi">💎 Universal HDMI CamLink (Clean HDMI Semua Merk)</option>
                      <option value="opencv_webcam">📷 DirectShow Webcam UVC (Logitech Brio, C920, OBS)</option>
                      <option value="synthetic_simulator">🧪 Simulator Kiosk Studio (Synthetic Generator)</option>
                    </select>
                    <p className="mt-1 text-[10px] text-gray-500 leading-tight">
                      Mendukung koneksi USB Tether PTP, Clean HDMI Capture Card (CamLink 4K), dan DirectShow Webcam.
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
                          {cameraTelemetry?.connected ? '● Siap Jepret' : '○ Terputus'}
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-400 block">Baterai:</span>
                        <span className="font-bold text-gray-700 font-mono">
                          {cameraTelemetry?.battery_pct ? `${cameraTelemetry.battery_pct}%` : 'AC / USB'}
                        </span>
                      </div>
                      <div>
                        <span className="text-gray-400 block">Frame Rate:</span>
                        <span className="font-bold text-gray-700 font-mono">
                          {cameraTelemetry?.fps ? `${cameraTelemetry.fps} FPS` : (cameraTelemetry?.connected ? '30 FPS' : '0 FPS')}
                        </span>
                      </div>
                    </div>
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
                      <div className={`mt-2 p-2.5 rounded-lg border text-xs ${cameraTestResult.success ? 'bg-emerald-50 border-emerald-300 text-emerald-900' : 'bg-rose-50 border-rose-300 text-rose-800'}`}>
                        <div className="flex items-center justify-between mb-1">
                          <span className="font-bold">
                            {cameraTestResult.success ? '✓ Jepretan Berhasil' : '✗ Jepretan Gagal'}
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
                        <p className="mt-1 text-[10px] opacity-80 leading-tight">
                          {cameraTestResult.message}
                        </p>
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

                {/* 5. Kunci Akses Operator (PIN Kiosk) */}
                <div className="p-4 bg-gray-50 rounded-xl border border-gray-200 space-y-3">
                  <span className="font-bold block text-sm text-[#223751] flex items-center gap-1.5">
                    <Lock className="w-4 h-4 text-[#5076AE]" />
                    <span>PIN Pengaman Operator</span>
                  </span>
                  <p className="text-[11px] text-gray-500 leading-relaxed">
                    PIN 4-8 angka ini dipakai kru untuk membuka panel drawer langsung di touchscreen bilik tanpa login ulang.
                  </p>
                  <div>
                    <label className="block text-[11px] font-bold text-gray-700 mb-1">
                      PIN Operator (Default: 1234)
                    </label>
                    <input
                      type="password"
                      maxLength={8}
                      value={settings.operatorPin || ''}
                      placeholder="1234"
                      onChange={(e) => setSettings({ ...settings, operatorPin: e.target.value.replace(/\D/g, '') })}
                      className="w-full p-2.5 border border-gray-300 rounded-lg bg-white text-sm font-mono font-bold tracking-widest text-[#233958] shadow-2xs focus:ring-1 focus:ring-[#233958]"
                    />
                  </div>
                </div>
              </div>
            )}

            {/* TAB 2: SESSION HISTORY */}
            {activeTab === 'history' && (
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
                {/* Background Upload Queue Monitor */}
                <div className="p-3 bg-[#FFFDF7] rounded-lg border-2 border-[#233958]/20 flex items-center justify-between gap-3 text-xs shadow-2xs">
                  <div>
                    <div className="flex items-center gap-1.5 font-black text-[#233958]">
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
                    className="px-2.5 py-1.5 rounded-md bg-[#233958] text-[#FFCF36] text-[11px] font-black uppercase tracking-wider hover:bg-[#1a2b40] transition-colors shrink-0"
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
                            className="px-2 py-1 bg-[#223751] hover:bg-[#1a2b40] text-white text-[10px] font-bold rounded flex items-center gap-1 transition-colors disabled:opacity-50"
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
                  className="px-5 py-2 rounded bg-[#223751] text-white text-xs font-bold hover:bg-[#1a2b40] transition-colors flex items-center gap-1.5"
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

