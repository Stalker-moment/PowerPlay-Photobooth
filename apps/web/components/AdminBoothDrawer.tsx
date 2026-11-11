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
  BoothSettingsData,
  BoothSessionHistoryItem
} from '../lib/api';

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
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [savingSettings, setSavingSettings] = useState(false);
  const [saveSuccess, setSaveSuccess] = useState(false);

  // Available OS printers discovered from hardware bridge
  const [discoveredPrinters, setDiscoveredPrinters] = useState<string[]>([]);

  useEffect(() => {
    if (!isOpen) { setIsAuthenticated(false); setPinError(null); return; }
    if (isOpen) {
      // Fetch settings
      getBoothSettings().then(setSettings).catch(() => {});

      // Query hardware bridge for discovered printers
      fetch('http://127.0.0.1:8765/health')
        .then((res) => res.json())
        .then((data) => {
          if (data?.printers?.available) {
            setDiscoveredPrinters(data.printers.available);
          }
        })
        .catch(() => {});
    }
  }, [isOpen]);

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

  const handleVerifyPin = async (e: React.FormEvent) => {
    e.preventDefault();
    try {
      const user = await getCurrentUser();
      if (!['ADMIN', 'ORGANIZER'].includes(user.role || '')) throw new Error();
      setIsAuthenticated(true);
      setPinError(null);
    } catch { setPinError('Masuk melalui halaman login dengan akun admin atau penyelenggara.'); }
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
            <div className="w-14 h-14 rounded-full bg-[#DDE9F8] text-[#223751] flex items-center justify-center mb-4">
              <Lock className="w-7 h-7 text-[#5076AE]" />
            </div>
            <h3 className="text-base font-bold text-[#223751]">Autentikasi Operator</h3>
            <p className="text-xs text-gray-500 mt-1 max-w-xs leading-relaxed">
              Gunakan akun admin untuk pengaturan global. Penyelenggara dapat melihat riwayat acaranya.
            </p>

            <a href="/login" className="mt-4 underline text-sm">Masuk ke akun operator</a>
            <form onSubmit={handleVerifyPin} className="mt-5 w-full max-w-xs space-y-3">
              {pinError && <p className="text-xs text-red-600 font-medium">{pinError}</p>}
              <button
                type="submit"
                className="w-full py-2.5 px-4 bg-[#223751] text-white text-xs font-bold rounded hover:bg-[#1a2b40] transition-colors"
              >
                Buka Pengaturan
              </button>
            </form>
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

                {/* 3. Konfigurasi Printer & Cetak Fisik */}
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
                      <option value="">Default OS Thermal Spooler</option>
                      {discoveredPrinters.map((p) => (
                        <option key={p} value={p}>{p}</option>
                      ))}
                    </select>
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
                </div>
              </div>
            )}

            {/* TAB 2: SESSION HISTORY */}
            {activeTab === 'history' && (
              <div className="flex-1 overflow-y-auto p-4 space-y-3">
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
                        <div className="w-10 h-14 bg-gray-100 rounded border border-gray-200 overflow-hidden shrink-0 flex items-center justify-center">
                          {item.thumbnailUrl ? <img
                            src={item.thumbnailUrl}
                            alt="Strip"
                            className="w-full h-full object-cover"
                            onError={(e: any) => { e.target.style.display = 'none'; }}
                          /> : <Camera aria-label="Pratinjau tidak tersedia" className="w-5 h-5 text-gray-400" />}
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

                        <div className="flex flex-col items-end gap-1 shrink-0">
                          <span className={`px-1.5 py-0.5 rounded text-[9px] font-bold ${
                            item.printCount > 0 ? 'bg-indigo-100 text-indigo-700' : 'bg-gray-100 text-gray-600'
                          }`}>
                            🖨️ {item.printCount} Cetak
                          </span>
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

