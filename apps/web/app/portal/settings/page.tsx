'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Check,
  Clock,
  CreditCard,
  Layers,
  Printer,
  RefreshCw,
  Save,
  ShieldCheck,
  Sparkles,
  AlertCircle,
  HardDrive,
} from 'lucide-react';
import AdminPortalShell from '../../../components/admin/AdminPortalShell';
import GoogleDriveSettingsCard from '../../../components/admin/GoogleDriveSettingsCard';
import DriveFolderImportCard from '../../../components/admin/DriveFolderImportCard';
import {
  BridgeCameraDeviceItem,
  BridgeHealthSnapshot,
  fetchBridgeCameraDevices,
  fetchBridgeHealth,
  switchBridgeCameraAdapter,
  testBridgePrintStrip,
  testBridgeShutter,
} from '../../../components/admin/adminBridgeHelpers';
import {
  BoothSettingsData,
  EventItem,
  getBoothSettings,
  getEvents,
  getGDriveStatus,
  getPaymentReadiness,
  GDriveStatusSummary,
  PaymentReadiness,
  triggerGDriveSync,
  updateBoothSettings,
} from '../../../lib/api';
import { BOOTH_LAYOUTS, BOOTH_STYLES } from '../../../lib/photobooth/designs';
import {
  BrowserVideoDevice,
  getSavedCameraDeviceId,
  listBrowserVideoDevices,
  pickPreferredBrowserCamera,
  saveCameraDeviceId,
} from '../../../lib/photobooth/cameraSelector';

function PortalSettingsContent({
  settings,
  setSettings,
  isId,
  refreshTrigger,
  onRegisterRefresh,
}: {
  settings: BoothSettingsData | null;
  setSettings: React.Dispatch<React.SetStateAction<BoothSettingsData | null>>;
  isId: boolean;
  refreshTrigger: number;
  onRegisterRefresh: (fn: () => Promise<void>) => void;
}) {
  const [form, setForm] = useState<BoothSettingsData>({
    mode: 'MODEL_1',
    activeEventSlug: '',
    captureDuration: 60,
    stylingDuration: 120,
    autoBurstInterval: 4,
    livePhotoDuration: 5,
    defaultLayout: 'a5-collage',
    defaultStyle: 'powerplay-a5-sunburst',
    allowedLayouts: null,
    allowedStyles: null,
    cameraAdapter: 'opencv',
    printerName: null,
    printerCopies: 1,
    silentPrintEnabled: true,
    isPaid: false,
    price: 25000,
    dokuMode: 'sandbox',
  });

  const [events, setEvents] = useState<EventItem[]>([]);
  const [readiness, setReadiness] = useState<PaymentReadiness | null>(null);
  const [bridgeHealth, setBridgeHealth] = useState<BridgeHealthSnapshot | null>(null);
  const [bridgeDevices, setBridgeDevices] = useState<BridgeCameraDeviceItem[]>([]);
  const [browserCameras, setBrowserCameras] = useState<BrowserVideoDevice[]>([]);
  const [selectedBrowserCam, setSelectedBrowserCam] = useState('');

  const [saving, setSaving] = useState(false);
  const [saveNotice, setSaveNotice] = useState<{ ok: boolean; msg: string } | null>(null);

  const [testingShutter, setTestingShutter] = useState(false);
  const [testCapture, setTestCapture] = useState<{
    success: boolean;
    imageBase64?: string;
    message: string;
    isStandbySplash?: boolean;
  } | null>(null);

  const [testingPrint, setTestingPrint] = useState(false);
  const [testPrintMsg, setTestPrintMsg] = useState<{ ok: boolean; msg: string } | null>(null);
  const [gdriveStatus, setGdriveStatus] = useState<GDriveStatusSummary | null>(null);
  const hasHydratedFormRef = useRef(false);

  useEffect(() => {
    if (settings && !hasHydratedFormRef.current) {
      hasHydratedFormRef.current = true;
      setForm((prev) => ({ ...prev, ...settings }));
    }
  }, [settings]);

  const loadAll = useCallback(async (forceHydrateForm = false) => {
    try {
      const [s, evList, ready, gd, bh, bdevs, webCams] = await Promise.all([
        getBoothSettings().catch(() => null),
        getEvents().catch(() => []),
        getPaymentReadiness().catch(() => null),
        getGDriveStatus().catch(() => null),
        fetchBridgeHealth(),
        fetchBridgeCameraDevices(),
        listBrowserVideoDevices(),
      ]);
      if (s && (!hasHydratedFormRef.current || forceHydrateForm)) {
        hasHydratedFormRef.current = true;
        setForm((prev) => ({ ...prev, ...s }));
      }
      if (s && forceHydrateForm) {
        setSettings(s);
      }
      setEvents(evList || []);
      setReadiness(ready);
      setGdriveStatus(gd);
      setBridgeHealth(bh);
      setBridgeDevices(bdevs);
      setBrowserCameras(webCams);
      const savedId = getSavedCameraDeviceId();
      const preferred = pickPreferredBrowserCamera(webCams, savedId || null, s?.cameraAdapter);
      setSelectedBrowserCam((prev) => prev || savedId || preferred?.deviceId || '');
    } catch {}
  }, [setSettings]);

  useEffect(() => {
    onRegisterRefresh(() => loadAll(true));
  }, [loadAll, onRegisterRefresh]);

  useEffect(() => {
    void loadAll(false);
  }, [loadAll, refreshTrigger]);

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    setSaveNotice(null);
    try {
      const updated = await updateBoothSettings(form);
      setSettings(updated);
      setForm((prev) => ({ ...prev, ...updated }));
      setSaveNotice({
        ok: true,
        msg: isId
          ? 'Pengaturan operator & bilik foto berhasil disimpan.'
          : 'Operator & booth settings saved cleanly.',
      });
    } catch (err: any) {
      setSaveNotice({
        ok: false,
        msg: err?.message || (isId ? 'Gagal menyimpan pengaturan.' : 'Failed to save settings.'),
      });
    } finally {
      setSaving(false);
    }
  };

  const handleSelectBrowserCam = (idVal: string) => {
    setSelectedBrowserCam(idVal);
    saveCameraDeviceId(idVal);
  };

  const handleSwitchAdapter = async (adapter: string) => {
    setForm((prev) => ({ ...prev, cameraAdapter: adapter }));
    const res = await switchBridgeCameraAdapter(adapter);
    await loadAll();
    if (!res.reachable) {
      setTestCapture({
        success: false,
        message: isId
          ? 'Pilihan tersimpan di form, tetapi Hardware Bridge lokal (:8765) sedang offline.'
          : 'Adapter updated, but local Hardware Bridge (:8765) is offline.',
      });
    } else if (!res.success && res.error) {
      setTestCapture({
        success: false,
        message: res.error,
      });
    }
  };

  const handleTestShutter = async () => {
    setTestingShutter(true);
    setTestCapture(null);
    try {
      const res = await testBridgeShutter();
      const t = res.telemetry;
      if (res.success && res.image_base64) {
        setTestCapture({
          success: true,
          imageBase64: res.image_base64,
          isStandbySplash: Boolean(res.is_standby_splash || t?.is_standby_splash),
          message:
            res.is_standby_splash || t?.is_standby_splash
              ? t?.hint ||
                'Kamera Sony terdeteksi, namun feed masih layar standby Imaging Edge (cek dial AUTO & Ctrl Smartphone OFF).'
              : `Jepretan uji berhasil (${res.width || 0}×${res.height || 0}px · ${t?.model || 'Kamera'}).`,
        });
      } else {
        setTestCapture({
          success: false,
          message: res.error || (isId ? 'Gagal mengambil foto uji.' : 'Test shutter capture failed.'),
        });
      }
      const bh = await fetchBridgeHealth();
      setBridgeHealth(bh);
    } finally {
      setTestingShutter(false);
    }
  };

  const handleTestPrint = async () => {
    setTestingPrint(true);
    setTestPrintMsg(null);
    try {
      const res = await testBridgePrintStrip(form.printerName);
      setTestPrintMsg({
        ok: Boolean(res.success),
        msg: res.success
          ? isId
            ? `Pola kalibrasi 300 DPI dikirim ke ${res.printer || form.printerName || 'printer default'}.`
            : `Calibration strip dispatched to ${res.printer || form.printerName || 'default printer'}.`
          : res.error || (isId ? 'Gagal mengirim test print.' : 'Test print failed.'),
      });
    } finally {
      setTestingPrint(false);
    }
  };

  const printersList =
    bridgeHealth?.printers?.detailed ||
    (bridgeHealth?.printers?.available || []).map((name) => ({ name, is_online: true }));

  return (
    <>
    <form onSubmit={handleSaveSettings} className="space-y-6 pb-8">
      {saveNotice && (
        <div
          role="status"
          className={`p-4 rounded-2xl border-2 text-xs font-black flex items-center gap-2 shadow-sm ${
            saveNotice.ok
              ? 'bg-emerald-50 border-emerald-500 text-emerald-900'
              : 'bg-red-50 border-red-500 text-red-900'
          }`}
        >
          {saveNotice.ok ? <Check className="w-4 h-4 shrink-0" /> : <AlertCircle className="w-4 h-4 shrink-0" />}
          <span>{saveNotice.msg}</span>
        </div>
      )}

      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 items-start">
        {/* Column 1: Session Flow, Event Binding & Pricing */}
        <div className="space-y-6">
          {/* Card A: Alur Pemotretan & Format Default */}
          <section className="bg-white rounded-2xl border border-[#2B2B2B]/12 p-5 sm:p-6 shadow-sm space-y-5">
            <div className="flex items-center gap-2 pb-3 border-b border-[#2B2B2B]/15">
              <Layers className="w-5 h-5 text-[#D12730]" />
              <h2 className="text-base font-black text-[#1E2D4D]">
                {isId ? '1. Mode Sesi, Acara & Bingkai Default' : '1. Booth Flow, Event & Default Frame'}
              </h2>
            </div>

            {/* Active Event */}
            <div>
              <label className="block text-xs font-black text-[#1E2D4D] mb-1.5">
                {isId ? 'Acara Aktif Kiosk (Event Binding)' : 'Active Booth Event'}
              </label>
              <select
                value={form.activeEventSlug || ''}
                onChange={(e) => setForm((p) => ({ ...p, activeEventSlug: e.target.value }))}
                className="w-full px-3 py-2.5 rounded-xl border border-[#2B2B2B]/12 bg-white text-xs font-bold text-[#1E2D4D]"
              >
                <option value="">{isId ? 'Pilih acara aktif… (otomatis acara publik terbaru)' : 'Auto select latest public event'}</option>
                {events.map((ev) => (
                  <option key={ev.id} value={ev.slug}>
                    {ev.title} ({ev.slug})
                  </option>
                ))}
              </select>
            </div>

            {/* Mode 1 vs Mode 2 */}
            <div>
              <span className="block text-xs font-black text-[#1E2D4D] mb-2">
                {isId ? 'Mode Pengambilan Foto' : 'Capture Engine Mode'}
              </span>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, mode: 'MODEL_1' }))}
                  className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                    form.mode === 'MODEL_1'
                      ? 'bg-[#FFD100] border-[#2B2B2B]/14 shadow-xs'
                      : 'bg-white border-[#2B2B2B]/25 hover:border-[#2B2B2B]/14'
                  }`}
                >
                  <p className="text-xs font-black text-[#1E2D4D]">Model 1 · Burst Otomatis</p>
                  <p className="text-[11px] text-[#5C6573] mt-0.5">
                    {isId ? 'Jepret berurutan otomatis dalam batas waktu.' : 'Automated sequential capture.'}
                  </p>
                </button>
                <button
                  type="button"
                  onClick={() => setForm((p) => ({ ...p, mode: 'MODEL_2' }))}
                  className={`p-3 rounded-xl border-2 text-left transition-all cursor-pointer ${
                    form.mode === 'MODEL_2'
                      ? 'bg-[#FFD100] border-[#2B2B2B]/14 shadow-xs'
                      : 'bg-white border-[#2B2B2B]/25 hover:border-[#2B2B2B]/14'
                  }`}
                >
                  <p className="text-xs font-black text-[#1E2D4D]">Model 2 · Cek & Foto Ulang</p>
                  <p className="text-[11px] text-[#5C6573] mt-0.5">
                    {isId ? 'Peserta bisa pilih Foto Ulang di setiap slot.' : 'Allows retake review after each slot.'}
                  </p>
                </button>
              </div>
            </div>

            {/* Timers */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div>
                <label className="block text-[11px] font-black text-[#1E2D4D] mb-1">
                  {isId ? 'Durasi Foto (detik)' : 'Capture Sec'}
                </label>
                <input
                  type="number"
                  min={15}
                  max={300}
                  value={form.captureDuration}
                  onChange={(e) => setForm((p) => ({ ...p, captureDuration: Number(e.target.value) || 60 }))}
                  className="w-full px-3 py-2 rounded-xl border border-[#2B2B2B]/12 bg-white text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-black text-[#1E2D4D] mb-1">
                  {isId ? 'Durasi Edit (detik)' : 'Style Sec'}
                </label>
                <input
                  type="number"
                  min={20}
                  max={600}
                  value={form.stylingDuration}
                  onChange={(e) => setForm((p) => ({ ...p, stylingDuration: Number(e.target.value) || 120 }))}
                  className="w-full px-3 py-2 rounded-xl border border-[#2B2B2B]/12 bg-white text-xs font-bold"
                />
              </div>
              <div>
                <label className="block text-[11px] font-black text-[#1E2D4D] mb-1">
                  {isId ? 'Jeda Burst (detik)' : 'Burst Int'}
                </label>
                <input
                  type="number"
                  min={2}
                  max={15}
                  value={form.autoBurstInterval}
                  onChange={(e) => setForm((p) => ({ ...p, autoBurstInterval: Number(e.target.value) || 4 }))}
                  className="w-full px-3 py-2 rounded-xl border border-[#2B2B2B]/12 bg-white text-xs font-bold"
                />
              </div>
            </div>

            {/* Live Photo & Countdown Duration */}
            <div className="p-3.5 rounded-xl bg-[#FAF7F0] border border-[#2B2B2B]/14 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <label className="block text-[11px] font-black text-[#1E2D4D]">
                    {isId ? 'Durasi Live Photo & Countdown (detik)' : 'Live Photo & Countdown Duration (sec)'}
                  </label>
                  <p className="text-[10px] text-[#5C6573]">
                    {isId
                      ? 'Live Photo direkam otomatis selama countdown berjalan hingga momen jepretan (default 5 detik).'
                      : 'Live Photo records automatically throughout the countdown right up to the shutter (default 5s).'}
                  </p>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    type="number"
                    min={2}
                    max={10}
                    value={form.livePhotoDuration ?? 5}
                    onChange={(e) =>
                      setForm((p) => ({
                        ...p,
                        livePhotoDuration: Math.max(2, Math.min(10, Number(e.target.value) || 5)),
                      }))
                    }
                    className="w-16 px-2.5 py-1.5 rounded-lg border border-[#2B2B2B]/15 bg-white text-xs font-mono font-black text-center text-[#1E2D4D]"
                  />
                  <span className="text-[11px] font-bold text-[#5C6573]">{isId ? 'detik' : 'sec'}</span>
                </div>
              </div>
              <div className="flex flex-wrap items-center gap-1.5">
                {[3, 5, 7, 10].map((sec) => {
                  const active = (form.livePhotoDuration ?? 5) === sec;
                  return (
                    <button
                      key={sec}
                      type="button"
                      onClick={() => setForm((p) => ({ ...p, livePhotoDuration: sec }))}
                      className={`px-2.5 py-1 rounded-lg text-[11px] font-black border transition-colors cursor-pointer ${
                        active
                          ? 'bg-[#84254F] text-white border-[#84254F]'
                          : 'bg-white text-[#1E2D4D] border-[#2B2B2B]/15 hover:bg-gray-50'
                      }`}
                    >
                      {sec}s{sec === 5 ? (isId ? ' (Default)' : ' (Default)') : ''}
                    </button>
                  );
                })}
              </div>
            </div>

            {/* Allowed Layouts & Borders (for Venue Paper / Printer Restrictions) */}
            {(() => {
              const allLayoutIds = BOOTH_LAYOUTS.map((l) => l.id);
              const activeLayoutSet = new Set(
                form.allowedLayouts && form.allowedLayouts.length > 0 ? form.allowedLayouts : allLayoutIds
              );
              const allStyleIds = BOOTH_STYLES.map((s) => s.id);
              const activeStyleSet = new Set(
                form.allowedStyles && form.allowedStyles.length > 0 ? form.allowedStyles : allStyleIds
              );
              const a5LayoutIds: string[] = BOOTH_LAYOUTS.filter((l) => l.id.startsWith('a5-')).map((l) => l.id);
              const a5StyleIds: string[] = BOOTH_STYLES.filter((s) => s.id.startsWith('powerplay-a5-')).map((s) => s.id);
              const ppStyleIds: string[] = BOOTH_STYLES.filter((s) => s.id.startsWith('powerplay-')).map((s) => s.id);

              const toggleLayout = (id: string) => {
                const next = new Set(activeLayoutSet);
                if (next.has(id)) {
                  if (next.size <= 1) return; // keep at least 1 active layout
                  next.delete(id);
                } else {
                  next.add(id);
                }
                const list = next.size === allLayoutIds.length ? null : Array.from(next);
                setForm((p) => ({
                  ...p,
                  allowedLayouts: list,
                  defaultLayout: list && !list.includes(p.defaultLayout) ? list[0] : p.defaultLayout,
                }));
              };

              const toggleStyle = (id: string) => {
                const next = new Set(activeStyleSet);
                if (next.has(id)) {
                  if (next.size <= 1) return; // keep at least 1 active border
                  next.delete(id);
                } else {
                  next.add(id);
                }
                const list = next.size === allStyleIds.length ? null : Array.from(next);
                setForm((p) => ({
                  ...p,
                  allowedStyles: list,
                  defaultStyle: list && !list.includes(p.defaultStyle) ? list[0] : p.defaultStyle,
                }));
              };

              const visibleDefaultLayouts = BOOTH_LAYOUTS.filter((l) => activeLayoutSet.has(l.id));
              const visibleDefaultStyles = BOOTH_STYLES.filter((s) => activeStyleSet.has(s.id));

              return (
                <>
                  {/* Allowed Paper / Layouts */}
                  <div className="p-3.5 rounded-xl bg-[#FAF7F0] border border-[#2B2B2B]/15 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="block text-xs font-black text-[#1E2D4D]">
                          {isId ? 'Format Kertas / Layout Aktif di Bilik' : 'Allowed Booth Layouts / Paper Formats'}
                        </span>
                        <p className="text-[11px] text-[#5C6573]">
                          {isId
                            ? 'Pilih format kertas yang muncul ke peserta (misal hanya A5 untuk printer biasa).'
                            : 'Control which paper formats guests can select at the kiosk.'}
                        </p>
                      </div>
                      <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded-full bg-white border border-[#2B2B2B]/15 text-[#1E2D4D]">
                        {activeLayoutSet.size}/{allLayoutIds.length} aktif
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            allowedLayouts: a5LayoutIds,
                            defaultLayout: 'a5-collage',
                          }))
                        }
                        className="px-2.5 py-1 rounded-lg bg-[#84254f] text-[#fff8dd] text-[10px] font-black cursor-pointer hover:bg-[#9b305c]"
                      >
                        {isId ? 'Preset: Hanya A5 (Printer Biasa)' : 'Preset: A5 Only'}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            allowedLayouts: ['a5-collage', 'a5-grid-4', '2-cut', 'polaroid', 'grid-4'],
                            defaultLayout: a5LayoutIds.includes(p.defaultLayout) ? p.defaultLayout : 'a5-collage',
                          }))
                        }
                        className="px-2.5 py-1 rounded-lg bg-white border border-[#2B2B2B]/20 text-[#1E2D4D] text-[10px] font-black cursor-pointer hover:bg-[#FFD100]/40"
                      >
                        {isId ? 'Preset: A5 + 4R' : 'Preset: A5 + 4R'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, allowedLayouts: null }))}
                        className="px-2.5 py-1 rounded-lg bg-white border border-[#2B2B2B]/20 text-[#5C6573] text-[10px] font-bold cursor-pointer hover:bg-gray-50"
                      >
                        {isId ? 'Aktifkan Semua' : 'Enable All'}
                      </button>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {BOOTH_LAYOUTS.map((l) => {
                        const checked = activeLayoutSet.has(l.id);
                        return (
                          <button
                            key={l.id}
                            type="button"
                            onClick={() => toggleLayout(l.id)}
                            className={`px-2.5 py-2 rounded-lg border text-left text-[11px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              checked
                                ? 'bg-white border-[#84254f] text-[#1E2D4D] font-black shadow-2xs'
                                : 'bg-white/50 border-[#2B2B2B]/15 text-[#7A8494] font-semibold opacity-70'
                            }`}
                          >
                            <span className="truncate">
                              {l.name} <span className="font-mono text-[10px] opacity-75">({l.paperSize || `${l.shots}x`})</span>
                            </span>
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center shrink-0 text-[10px] ${
                                checked ? 'bg-[#84254f] text-white' : 'border border-gray-300 bg-white'
                              }`}
                            >
                              {checked ? '✓' : ''}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Allowed Border Themes */}
                  <div className="p-3.5 rounded-xl bg-[#FAF7F0] border border-[#2B2B2B]/15 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <span className="block text-xs font-black text-[#1E2D4D]">
                          {isId ? 'Mode Border / Tema Bingkai Aktif' : 'Allowed Frame Borders / Themes'}
                        </span>
                        <p className="text-[11px] text-[#5C6573]">
                          {isId
                            ? 'Aktifkan hanya border yang sesuai tema & printer acara.'
                            : 'Choose which frame borders appear to booth guests.'}
                        </p>
                      </div>
                      <span className="text-[10px] font-mono font-black px-2 py-0.5 rounded-full bg-white border border-[#2B2B2B]/15 text-[#1E2D4D]">
                        {activeStyleSet.size}/{allStyleIds.length} aktif
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            allowedStyles: a5StyleIds,
                            defaultStyle: a5StyleIds.includes(p.defaultStyle) ? p.defaultStyle : 'powerplay-a5-sunburst',
                          }))
                        }
                        className="px-2.5 py-1 rounded-lg bg-[#84254f] text-[#fff8dd] text-[10px] font-black cursor-pointer hover:bg-[#9b305c]"
                      >
                        {isId ? `Hanya A5 PowerPlay (${a5StyleIds.length})` : `A5 PowerPlay Only (${a5StyleIds.length})`}
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          setForm((p) => ({
                            ...p,
                            allowedStyles: ppStyleIds,
                            defaultStyle: ppStyleIds.includes(p.defaultStyle) ? p.defaultStyle : 'powerplay-a5-sunburst',
                          }))
                        }
                        className="px-2.5 py-1 rounded-lg bg-white border border-[#2B2B2B]/20 text-[#1E2D4D] text-[10px] font-black cursor-pointer hover:bg-[#FFD100]/40"
                      >
                        {isId ? `Semua PowerPlay (${ppStyleIds.length})` : `All PowerPlay (${ppStyleIds.length})`}
                      </button>
                      <button
                        type="button"
                        onClick={() => setForm((p) => ({ ...p, allowedStyles: null }))}
                        className="px-2.5 py-1 rounded-lg bg-white border border-[#2B2B2B]/20 text-[#5C6573] text-[10px] font-bold cursor-pointer hover:bg-gray-50"
                      >
                        {isId ? `Semua Tema (${allStyleIds.length})` : `All Themes (${allStyleIds.length})`}
                      </button>
                    </div>
                    <div className="max-h-56 overflow-y-auto pr-1 grid grid-cols-1 sm:grid-cols-2 gap-1.5">
                      {BOOTH_STYLES.map((s) => {
                        const checked = activeStyleSet.has(s.id);
                        const isA5Theme = s.id.startsWith('powerplay-a5-');
                        return (
                          <button
                            key={s.id}
                            type="button"
                            onClick={() => toggleStyle(s.id)}
                            title={s.description}
                            className={`px-2.5 py-1.5 rounded-lg border text-left text-[11px] flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                              checked
                                ? 'bg-white border-[#84254f] text-[#1E2D4D] font-bold shadow-2xs'
                                : 'bg-white/40 border-[#2B2B2B]/12 text-[#7A8494] opacity-65'
                            }`}
                          >
                            <span className="flex items-center gap-2 min-w-0">
                              <span
                                className="w-3.5 h-3.5 rounded-full shrink-0 border"
                                style={{ backgroundColor: s.palette.bg, borderColor: s.palette.border }}
                              />
                              <span className="truncate">{s.name}</span>
                              {isA5Theme && (
                                <span className="text-[9px] font-mono font-black px-1 py-0.2 rounded bg-[#84254f]/10 text-[#84254f] shrink-0">
                                  A5
                                </span>
                              )}
                            </span>
                            <span
                              className={`w-4 h-4 rounded flex items-center justify-center shrink-0 text-[10px] ${
                                checked ? 'bg-[#84254f] text-white' : 'border border-gray-300 bg-white'
                              }`}
                            >
                              {checked ? '✓' : ''}
                            </span>
                          </button>
                        );
                      })}
                    </div>
                  </div>

                  {/* Defaults */}
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="block text-xs font-black text-[#1E2D4D] mb-1">
                        {isId ? 'Layout Bawaan' : 'Default Layout'}
                      </label>
                      <select
                        value={form.defaultLayout}
                        onChange={(e) => setForm((p) => ({ ...p, defaultLayout: e.target.value }))}
                        className="w-full px-3 py-2.5 rounded-xl border border-[#2B2B2B]/12 bg-white text-xs font-bold"
                      >
                        {visibleDefaultLayouts.map((l) => (
                          <option key={l.id} value={l.id}>
                            {l.name} ({l.shots} foto{l.paperSize ? ` · ${l.paperSize}` : ''})
                          </option>
                        ))}
                      </select>
                    </div>
                    <div>
                      <label className="block text-xs font-black text-[#1E2D4D] mb-1">
                        {isId ? 'Bingkai Bawaan' : 'Default Frame'}
                      </label>
                      <select
                        value={form.defaultStyle}
                        onChange={(e) => setForm((p) => ({ ...p, defaultStyle: e.target.value }))}
                        className="w-full px-3 py-2.5 rounded-xl border border-[#2B2B2B]/12 bg-white text-xs font-bold"
                      >
                        {visibleDefaultStyles.map((s) => (
                          <option key={s.id} value={s.id}>
                            {s.name}
                          </option>
                        ))}
                      </select>
                    </div>
                  </div>
                </>
              );
            })()}
          </section>

          {/* Card B: Payment Mode & Price */}
          <section className="bg-white rounded-2xl border border-[#2B2B2B]/12 p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#2B2B2B]/15">
              <div className="flex items-center gap-2">
                <CreditCard className="w-5 h-5 text-emerald-700" />
                <h2 className="text-base font-black text-[#1E2D4D]">
                  {isId ? '2. Tarif & Mode Pembayaran Kiosk' : '2. Booth Pricing & Payment'}
                </h2>
              </div>
              <span className="px-2.5 py-0.5 rounded-full border border-[#2B2B2B]/14 bg-[#FAF7F0] text-[10px] font-mono font-black uppercase">
                {readiness?.mode === 'production' ? 'LIVE' : 'SANDBOX'}
              </span>
            </div>

            <div className="flex items-center justify-between gap-4 p-3.5 rounded-xl bg-[#FAF7F0] border border-[#2B2B2B]/20">
              <div>
                <p className="text-xs font-black text-[#1E2D4D]">
                  {isId ? 'Aktifkan Mode Berbayar' : 'Enable Paid Sessions'}
                </p>
                <p className="text-[11px] text-[#5C6573]">
                  {isId
                    ? 'Jika aktif, tamu diminta bayar QRIS/Digital sebelum kamera terbuka.'
                    : 'Requires payment verification before camera capture starts.'}
                </p>
              </div>
              <button
                type="button"
                role="switch"
                aria-checked={Boolean(form.isPaid)}
                onClick={() => setForm((p) => ({ ...p, isPaid: !p.isPaid }))}
                className={`px-4 py-2 rounded-xl border border-[#2B2B2B]/12 text-xs font-black transition-all cursor-pointer shrink-0 ${
                  form.isPaid
                    ? 'bg-emerald-500 text-white shadow-2xs'
                    : 'bg-white text-[#1E2D4D]'
                }`}
              >
                {form.isPaid ? (isId ? 'BERBAYAR' : 'PAID') : isId ? 'GRATIS' : 'FREE'}
              </button>
            </div>

            {form.isPaid && (
              <div>
                <label className="block text-xs font-black text-[#1E2D4D] mb-1">
                  {isId ? 'Tarif per Sesi (IDR)' : 'Price per Session (IDR)'}
                </label>
                <input
                  type="number"
                  min={1000}
                  step={500}
                  value={form.price || 25000}
                  onChange={(e) => setForm((p) => ({ ...p, price: Number(e.target.value) || 25000 }))}
                  className="w-full px-3 py-2.5 rounded-xl border border-[#2B2B2B]/12 bg-white text-sm font-black"
                />
              </div>
            )}
          </section>
        </div>

        {/* Column 2: External Camera (Sony A6000) & Printer Spooler */}
        <div className="space-y-6">
          {/* Card C: Kamera Browser + Sony Hardware Bridge */}
          <section className="bg-white rounded-2xl border border-[#2B2B2B]/12 p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex items-center justify-between gap-2 pb-3 border-b border-[#2B2B2B]/15">
              <div className="flex items-center gap-2">
                <Camera className="w-5 h-5 text-[#1f999b]" />
                <h2 className="text-base font-black text-[#1E2D4D]">
                  {isId ? '3. Kamera Sony A6000 / Eksternal & Browser' : '3. Sony A6000 / External & Browser Camera'}
                </h2>
              </div>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-black border ${
                  bridgeHealth?.camera?.connected
                    ? 'bg-emerald-100 text-emerald-900 border-emerald-400'
                    : bridgeHealth
                    ? 'bg-amber-100 text-amber-900 border-amber-400'
                    : 'bg-gray-100 text-gray-600 border-gray-300'
                }`}
              >
                {bridgeHealth?.camera?.connected
                  ? '● Terhubung'
                  : bridgeHealth
                  ? '○ Terputus'
                  : 'Bridge Offline'}
              </span>
            </div>

            {/* Browser Camera Selector */}
            <div className="p-3.5 rounded-xl bg-[#EEF5FD] border border-[#2B2B2B]/20 space-y-2">
              <label className="block text-xs font-black text-[#1E2D4D]">
                {isId ? 'Kamera Pilihan untuk Layar /photobooth' : 'Preferred Browser Camera'}
              </label>
              <select
                value={selectedBrowserCam}
                onChange={(e) => handleSelectBrowserCam(e.target.value)}
                className="w-full px-3 py-2 rounded-xl border border-[#2B2B2B]/12 bg-white text-xs font-bold"
              >
                <option value="">{isId ? 'Otomatis (utamakan Sony / eksternal)' : 'Auto (prefer external)'}</option>
                {browserCameras.map((c) => (
                  <option key={c.deviceId || c.label} value={c.deviceId}>
                    {c.label} {c.isSony ? '★ Sony' : c.isExternal ? '★ Eksternal' : ''}
                  </option>
                ))}
              </select>
            </div>

            {/* Hardware Bridge Adapter */}
            <div>
              <label className="block text-xs font-black text-[#1E2D4D] mb-1">
                {isId ? 'Adapter Hardware Bridge (:8765)' : 'Hardware Bridge Adapter (:8765)'}
              </label>
              <select
                value={form.cameraAdapter || 'opencv'}
                onChange={(e) => void handleSwitchAdapter(e.target.value)}
                className="w-full px-3 py-2.5 rounded-xl border border-[#2B2B2B]/12 bg-white text-xs font-bold"
              >
                <option value="sony_alpha">Sony Alpha A6000 / ZV (PC Remote / Imaging Edge)</option>
                <option value="camlink_hdmi">Universal HDMI Capture Card (Cam Link / USB3 HDMI)</option>
                <option value="canon_edsdk">Canon EOS DSLR/Mirrorless (EDSDK / PTP)</option>
                <option value="opencv">Auto DirectShow / MSMF Webcam</option>
                <option value="opencv_synthetic">Simulasi Generator Uji (Synthetic)</option>
              </select>
            </div>

            {/* Detected Windows Camera Cards */}
            {bridgeDevices.length > 0 && (
              <div className="space-y-1.5">
                <span className="text-[11px] font-black text-[#5C6573] uppercase">
                  {isId ? 'Perangkat Terdeteksi Windows:' : 'Detected Windows Devices:'}
                </span>
                <div className="max-h-44 overflow-y-auto space-y-1.5 pr-1">
                  {bridgeDevices.slice(0, 6).map((dev) => (
                    <div
                      key={dev.id}
                      className="p-2.5 rounded-xl bg-white border border-[#2B2B2B]/20 flex items-center justify-between gap-2 text-[11px]"
                    >
                      <div className="min-w-0">
                        <p className="font-black text-[#1E2D4D] truncate">{dev.name}</p>
                        <p className="text-[10px] text-[#5C6573] truncate">
                          {dev.protocol} {dev.usb_mode ? `· ${dev.usb_mode}` : ''}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() => void handleSwitchAdapter(dev.adapter)}
                        className="px-2.5 py-1 rounded-lg border border-[#2B2B2B]/14 bg-[#FFD100] text-[#1E2D4D] font-black text-[10px] shrink-0 cursor-pointer"
                      >
                        {isId ? 'Pakai' : 'Use'}
                      </button>
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={() => void handleTestShutter()}
              disabled={testingShutter}
              className="w-full py-2.5 px-4 rounded-xl border border-[#2B2B2B]/12 bg-white hover:bg-[#FAF7F0] text-[#1E2D4D] font-black text-xs shadow-2xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <RefreshCw className={`w-3.5 h-3.5 ${testingShutter ? 'animate-spin' : ''}`} />
              <span>{testingShutter ? 'Mengambil Jepretan…' : 'Test Jepret Hardware Camera'}</span>
            </button>

            {testCapture && (
              <div
                className={`p-3 rounded-xl border text-xs ${
                  testCapture.success && !testCapture.isStandbySplash
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : 'bg-amber-50 border-amber-300 text-amber-900'
                }`}
              >
                <p className="font-bold">{testCapture.message}</p>
                {testCapture.imageBase64 && (
                  <img
                    src={testCapture.imageBase64}
                    alt="Hasil Test Jepret"
                    className="mt-2 rounded-lg border border-[#2B2B2B]/20 max-h-40 w-auto object-contain"
                  />
                )}
              </div>
            )}
          </section>

          {/* Card D: Printer Configuration */}
          <section className="bg-white rounded-2xl border border-[#2B2B2B]/12 p-5 sm:p-6 shadow-sm space-y-4">
            <div className="flex items-center gap-2 pb-3 border-b border-[#2B2B2B]/15">
              <Printer className="w-5 h-5 text-[#D12730]" />
              <h2 className="text-base font-black text-[#1E2D4D]">
                {isId ? '4. Pengaturan Printer Thermal / Inkjet' : '4. Printer Spooler Configuration'}
              </h2>
            </div>

            <div>
              <label className="block text-xs font-black text-[#1E2D4D] mb-1">
                {isId ? 'Nama Printer Sistem' : 'System Printer'}
              </label>
              <select
                value={form.printerName || ''}
                onChange={(e) => setForm((p) => ({ ...p, printerName: e.target.value || null }))}
                className="w-full px-3 py-2.5 rounded-xl border border-[#2B2B2B]/12 bg-white text-xs font-bold"
              >
                <option value="">{isId ? 'Gunakan Printer Default OS' : 'Use OS Default Printer'}</option>
                {printersList.map((pr) => (
                  <option key={pr.name} value={pr.name}>
                    {pr.name} {pr.is_online ? '(Online)' : '(Offline)'}
                  </option>
                ))}
              </select>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-center">
              <div>
                <label className="block text-[11px] font-black text-[#1E2D4D] mb-1">
                  {isId ? 'Jumlah Copy per Sesi' : 'Copies per Session'}
                </label>
                <input
                  type="number"
                  min={1}
                  max={5}
                  value={form.printerCopies || 1}
                  onChange={(e) => setForm((p) => ({ ...p, printerCopies: Number(e.target.value) || 1 }))}
                  className="w-full px-3 py-2 rounded-xl border border-[#2B2B2B]/12 bg-white text-xs font-bold"
                />
              </div>

              <div className="flex items-center justify-between p-3 rounded-xl bg-[#FAF7F0] border border-[#2B2B2B]/20">
                <span className="text-xs font-black text-[#1E2D4D]">Silent Print</span>
                <button
                  type="button"
                  role="switch"
                  aria-checked={Boolean(form.silentPrintEnabled)}
                  onClick={() => setForm((p) => ({ ...p, silentPrintEnabled: !p.silentPrintEnabled }))}
                  className={`px-3 py-1 rounded-lg border border-[#2B2B2B]/14 text-[11px] font-black cursor-pointer ${
                    form.silentPrintEnabled ? 'bg-[#425D9A] text-white' : 'bg-white text-[#1E2D4D]'
                  }`}
                >
                  {form.silentPrintEnabled ? 'ON' : 'OFF'}
                </button>
              </div>
            </div>

            <button
              type="button"
              onClick={() => void handleTestPrint()}
              disabled={testingPrint}
              className="w-full py-2.5 px-4 rounded-xl border border-[#2B2B2B]/12 bg-white hover:bg-[#FAF7F0] text-[#1E2D4D] font-black text-xs shadow-2xs flex items-center justify-center gap-2 cursor-pointer disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{testingPrint ? 'Mengirim ke Printer…' : 'Test Print Strip Kalibrasi (300 DPI)'}</span>
            </button>

            {testPrintMsg && (
              <p
                className={`p-3 rounded-xl text-xs font-bold border ${
                  testPrintMsg.ok
                    ? 'bg-emerald-50 border-emerald-300 text-emerald-900'
                    : 'bg-red-50 border-red-300 text-red-900'
                }`}
              >
                {testPrintMsg.msg}
              </p>
            )}
          </section>

          {/* 5. Google Drive Full-Size Auto-Offload & API Key */}
          <GoogleDriveSettingsCard
            gdriveStatus={gdriveStatus}
            onStatusChange={setGdriveStatus}
            isId={isId}
          />
        </div>
      </div>

      {/* Save Sticky Action Bar */}
      <div className="sticky bottom-3 z-20 bg-[#1E2D4D] text-white p-3.5 sm:p-4 rounded-2xl border border-[#2B2B2B]/12 shadow-sm flex flex-col sm:flex-row items-center justify-between gap-3">
        <div className="flex items-center gap-2 text-xs font-bold">
          <ShieldCheck className="w-4 h-4 text-[#FFD100] shrink-0" />
          <span>
            {isId
              ? 'Perubahan tarif & mode foto langsung berlaku saat disimpan ke server.'
              : 'Mode & pricing changes take effect immediately once saved.'}
          </span>
        </div>
        <button
          type="submit"
          disabled={saving}
          className="w-full sm:w-auto px-6 py-3 rounded-xl bg-[#FFD100] hover:bg-[#F2C600] text-[#1E2D4D] font-black text-xs uppercase tracking-wider border-2 border-white flex items-center justify-center gap-2 cursor-pointer disabled:opacity-60"
        >
          <Save className="w-4 h-4" />
          <span>{saving ? (isId ? 'Menyimpan…' : 'Saving…') : isId ? 'Simpan Pengaturan' : 'Save Settings'}</span>
        </button>
      </div>
    </form>

    {/* 6. Recursive Google Drive Folder Scanner & Photo-First Importer */}
    <div className="mt-5">
      <DriveFolderImportCard
        events={events}
        gdriveStatus={gdriveStatus}
        isId={isId}
      />
    </div>
    </>
  );
}

export default function PortalSettingsPage() {
  const [refreshTrigger] = useState(0);
  const [refreshing, setRefreshing] = useState(false);
  const refreshFnRef = useRef<(() => Promise<void>) | null>(null);

  const registerRefresh = useCallback((fn: () => Promise<void>) => {
    refreshFnRef.current = fn;
  }, []);

  const handleRefresh = useCallback(async () => {
    setRefreshing(true);
    try {
      if (refreshFnRef.current) await refreshFnRef.current();
    } finally {
      setRefreshing(false);
    }
  }, []);

  return (
    <AdminPortalShell
      titleId="Pengaturan Bilik, Kamera & Printer"
      titleEn="Booth, Camera & Printer Settings"
      subtitleId="Konfigurasi terpadu operator tanpa perlu pintasan keyboard desktop"
      subtitleEn="Unified operator setup for capture modes, pricing, Sony A6000 & printer"
      onRefresh={handleRefresh}
      refreshing={refreshing}
    >
      {({ settings, setSettings, isId }) => (
        <PortalSettingsContent
          settings={settings}
          setSettings={setSettings}
          isId={isId}
          refreshTrigger={refreshTrigger}
          onRegisterRefresh={registerRefresh}
        />
      )}
    </AdminPortalShell>
  );
}
