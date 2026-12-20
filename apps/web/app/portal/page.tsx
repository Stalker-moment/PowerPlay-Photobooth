'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  Camera,
  Settings,
  Images,
  History,
  ArrowUpRight,
  CreditCard,
  Printer,
  Sparkles,
  ChevronRight,
  CheckCircle2,
  AlertCircle,
} from 'lucide-react';
import AdminPortalShell from '../../components/admin/AdminPortalShell';
import {
  BridgeHealthSnapshot,
  dispatchAdminSessionReprint,
  fetchBridgeHealth,
} from '../../components/admin/adminBridgeHelpers';
import {
  getPaymentReadiness,
  PaymentReadiness,
  getBoothHistory,
  getPaymentTransactions,
  BoothSessionHistoryItem,
  BoothSettingsData,
} from '../../lib/api';
import {
  addPaperSheets,
  getPaperTrackerState,
  PaperTrackerState,
  setPaperCount,
  subscribePaperTracker,
} from '../../lib/photobooth/paperTracker';

function PortalOverviewContent({
  settings,
  isId,
  refreshTrigger,
  onRegisterRefresh,
}: {
  settings: BoothSettingsData | null;
  isId: boolean;
  refreshTrigger: number;
  onRegisterRefresh: (fn: () => Promise<void>) => void;
}) {
  const [history, setHistory] = useState<BoothSessionHistoryItem[]>([]);
  const [txSummary, setTxSummary] = useState({ totalRevenue: 0, totalTransactions: 0, paidCount: 0 });
  const [paymentReadiness, setPaymentReadiness] = useState<PaymentReadiness | null>(null);
  const [bridgeHealth, setBridgeHealth] = useState<BridgeHealthSnapshot | null>(null);
  const [dataError, setDataError] = useState<string | null>(null);
  const [reprintingId, setReprintingId] = useState<string | null>(null);
  const [reprintMsg, setReprintMsg] = useState<string | null>(null);
  const [paperState, setPaperState] = useState<PaperTrackerState>({ remaining: 100, capacity: 100, updatedAt: '' });
  const reprintBusyRef = useRef(false);

  useEffect(() => {
    setPaperState(getPaperTrackerState());
    return subscribePaperTracker(setPaperState);
  }, []);

  const loadOverview = useCallback(async () => {
    if (
      process.env.NODE_ENV === 'development' &&
      typeof window !== 'undefined' &&
      new URLSearchParams(window.location.search).get('preview') === 'admin'
    ) {
      setPaymentReadiness({
        mode: 'sandbox',
        ready: true,
        missing: [],
        merchantId: 'Contoh',
        terminalId: 'T01',
        production: { ready: false, missing: ['terminalId'] },
      });
      return;
    }

    setDataError(null);
    try {
      const [histData, txData] = await Promise.all([
        getBoothHistory(),
        getPaymentTransactions(),
      ]);
      getPaymentReadiness().then(setPaymentReadiness).catch(() => setPaymentReadiness(null));
      fetchBridgeHealth().then(setBridgeHealth).catch(() => setBridgeHealth(null));
      setHistory(histData || []);
      setTxSummary({
        totalRevenue: txData.totalRevenue || 0,
        totalTransactions: txData.totalTransactions || 0,
        paidCount: txData.paidCount || 0,
      });
    } catch {
      setDataError(
        isId
          ? 'Data belum dapat dimuat. Periksa koneksi atau masuk kembali.'
          : 'Data could not be loaded. Check your connection or sign in again.'
      );
    }
  }, [isId]);

  useEffect(() => {
    onRegisterRefresh(loadOverview);
  }, [loadOverview, onRegisterRefresh]);

  useEffect(() => {
    void loadOverview();
  }, [loadOverview, refreshTrigger]);

  const totalPrints = useMemo(
    () => history.reduce((sum, item) => sum + (item.printCount || 0), 0),
    [history]
  );

  const unlockedCount = useMemo(
    () => history.filter((item) => item.isUnlocked).length,
    [history]
  );

  const handleReprint = async (sessionId: string) => {
    if (reprintBusyRef.current) return;
    reprintBusyRef.current = true;
    setReprintingId(sessionId);
    setReprintMsg(null);
    try {
      const msg = await dispatchAdminSessionReprint(sessionId, settings?.printerName, isId);
      setReprintMsg(msg);
      await loadOverview();
      setTimeout(() => setReprintMsg(null), 4000);
    } catch (err: any) {
      setReprintMsg(err?.message || (isId ? 'Gagal mencetak ulang.' : 'Reprint failed.'));
    } finally {
      reprintBusyRef.current = false;
      setReprintingId(null);
    }
  };

  return (
    <div className="space-y-6">
      {dataError && (
        <div role="alert" className="rounded-2xl border-2 border-red-400 bg-red-50 p-4 flex flex-wrap items-center justify-between gap-3 text-xs font-bold text-red-900">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{dataError}</span>
          </div>
          <button type="button" className="underline font-black" onClick={() => void loadOverview()}>
            {isId ? 'Coba lagi' : 'Try again'}
          </button>
        </div>
      )}

      {reprintMsg && (
        <div className="p-4 rounded-2xl border border-[#2B2B2B]/12 bg-white text-xs font-bold flex items-center gap-2 shadow-sm">
          <Sparkles className="w-4 h-4 text-[#D12730] shrink-0" />
          <span>{reprintMsg}</span>
        </div>
      )}

      {/* 4 KPI Metric Cards */}
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-[#2B2B2B]/12 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-mono font-black text-[#5C6573] uppercase tracking-wider">
              {isId ? 'SESI TERSIMPAN' : 'SAVED SESSIONS'}
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#FFD100] border border-[#2B2B2B]/12 flex items-center justify-center">
              <Camera className="w-4 h-4 text-[#1E2D4D]" />
            </div>
          </div>
          <div>
            <h2 className="text-3xl font-black text-[#1E2D4D]">{history.length}</h2>
            <p className="text-[11px] font-bold text-[#5C6573] mt-1">
              {isId ? 'Total sesi bilik foto' : 'Total booth sessions'}
            </p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#2B2B2B]/12 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-mono font-black text-[#5C6573] uppercase tracking-wider">
              {isId ? 'OMZET LUNAS' : 'PAID REVENUE'}
            </span>
            <div className="w-9 h-9 rounded-xl bg-emerald-100 border border-[#2B2B2B]/12 flex items-center justify-center">
              <CreditCard className="w-4 h-4 text-emerald-800" />
            </div>
          </div>
          <div>
            <h2 className="text-2xl sm:text-3xl font-black text-[#1E2D4D] truncate">
              Rp {txSummary.totalRevenue.toLocaleString('id-ID')}
            </h2>
            <p className="text-[11px] font-bold text-emerald-800 mt-1">
              {txSummary.paidCount} {isId ? 'transaksi lunas' : 'settled payments'}
            </p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#2B2B2B]/12 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-mono font-black text-[#5C6573] uppercase tracking-wider">
              {isId ? 'PERMINTAAN CETAK' : 'PRINT JOBS'}
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#FCE3EC] border border-[#2B2B2B]/12 flex items-center justify-center">
              <Printer className="w-4 h-4 text-[#D12730]" />
            </div>
          </div>
          <div>
            <h2 className="text-3xl font-black text-[#1E2D4D]">{totalPrints}</h2>
            <p className="text-[11px] font-bold text-[#5C6573] mt-1">
              {isId ? 'Lembar cetak tercatat' : 'Recorded print requests'}
            </p>
          </div>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#2B2B2B]/12 shadow-sm flex flex-col justify-between">
          <div className="flex items-center justify-between mb-3">
            <span className="text-[11px] font-mono font-black text-[#5C6573] uppercase tracking-wider">
              {isId ? 'TERKLAIM PESERTA' : 'CLAIMED'}
            </span>
            <div className="w-9 h-9 rounded-xl bg-[#DDF4F4] border border-[#2B2B2B]/12 flex items-center justify-center">
              <Sparkles className="w-4 h-4 text-[#1f999b]" />
            </div>
          </div>
          <div>
            <h2 className="text-3xl font-black text-[#1E2D4D]">{unlockedCount}</h2>
            <p className="text-[11px] font-bold text-[#5C6573] mt-1">
              {isId ? 'Pengunjung telah mengisi data' : 'Guest details collected'}
            </p>
          </div>
        </div>
      </div>

      {/* Quick Action Cards -> Dedicated Routes */}
      <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
        <Link
          href="/photobooth"
          className="p-5 sm:p-6 rounded-2xl border border-[#2B2B2B]/12 bg-[#FFD100] hover:bg-[#F2C600] shadow-sm flex flex-col justify-between transition-all group"
        >
          <div>
            <div className="w-11 h-11 rounded-xl bg-white border border-[#2B2B2B]/12 flex items-center justify-center mb-3 shadow-2xs">
              <Camera className="w-5 h-5 text-[#1E2D4D]" />
            </div>
            <span className="text-[10px] font-mono font-black uppercase text-[#D12730]">01 / KIOSK</span>
            <h3 className="text-lg font-black text-[#1E2D4D] mt-1 mb-1.5">
              {isId ? 'Buka Photobooth Kiosk' : 'Open Photobooth Kiosk'}
            </h3>
            <p className="text-xs text-[#1E2D4D]/85 leading-relaxed">
              {isId
                ? 'Mulai layar sesi foto peserta dengan bingkai Betawi, kamera eksternal, & QR.'
                : 'Launch the participant booth screen with Betawi frames, DSLR, & QR delivery.'}
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-[#2B2B2B]/20 flex items-center justify-between font-black text-xs text-[#1E2D4D]">
            <span>{isId ? 'Buka Layar Kiosk' : 'Launch Screen'}</span>
            <ArrowUpRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
          </div>
        </Link>

        <Link
          href="/portal/settings"
          className="p-5 sm:p-6 rounded-2xl border border-[#2B2B2B]/12 bg-white hover:bg-white shadow-sm flex flex-col justify-between transition-all group"
        >
          <div>
            <div className="w-11 h-11 rounded-xl bg-[#FCE3EC] border border-[#2B2B2B]/12 flex items-center justify-center mb-3 shadow-2xs">
              <Settings className="w-5 h-5 text-[#D12730]" />
            </div>
            <span className="text-[10px] font-mono font-black uppercase text-[#D12730]">02 / HARDWARE & TARIF</span>
            <h3 className="text-lg font-black text-[#1E2D4D] mt-1 mb-1.5">
              {isId ? 'Pengaturan Bilik & Kamera' : 'Booth & Camera Settings'}
            </h3>
            <p className="text-xs text-[#5C6573] leading-relaxed">
              {isId
                ? 'Atur Sony A6000 / webcam, printer thermal, tarif sesi, mode jepret, & acara aktif.'
                : 'Configure Sony A6000 / webcam, thermal printer, pricing, capture mode, & active event.'}
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-[#2B2B2B]/15 flex items-center justify-between font-black text-xs text-[#1E2D4D]">
            <span>{isId ? 'Buka Halaman Pengaturan' : 'Open Settings Page'}</span>
            <ArrowUpRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
          </div>
        </Link>

        <Link
          href="/organizer"
          className="p-5 sm:p-6 rounded-2xl border border-[#2B2B2B]/12 bg-[#E8F6F5] hover:bg-[#dbf0ef] shadow-sm flex flex-col justify-between transition-all group"
        >
          <div>
            <div className="w-11 h-11 rounded-xl bg-white border border-[#2B2B2B]/12 flex items-center justify-center mb-3 shadow-2xs">
              <Images className="w-5 h-5 text-[#1f999b]" />
            </div>
            <span className="text-[10px] font-mono font-black uppercase text-[#1f999b]">03 / MEDIA EVENT</span>
            <h3 className="text-lg font-black text-[#1E2D4D] mt-1 mb-1.5">
              {isId ? 'Studio Dokumentasi Acara' : 'Event Documentation'}
            </h3>
            <p className="text-xs text-[#1E2D4D]/80 leading-relaxed">
              {isId
                ? 'Buat acara baru, unggah foto dokumentasi tim media, dan unduh daftar kontak peserta.'
                : 'Manage events, upload media team photography, and export participant leads.'}
            </p>
          </div>
          <div className="mt-4 pt-3 border-t border-[#2B2B2B]/15 flex items-center justify-between font-black text-xs text-[#1E2D4D]">
            <span>{isId ? 'Buka Studio Panitia' : 'Open Organiser Studio'}</span>
            <ArrowUpRight className="w-4 h-4 group-hover:translate-x-0.5 transition-transform" />
          </div>
        </Link>
      </div>

      {/* Live Station Readiness Checklist */}
      <section className="bg-white rounded-2xl border border-[#2B2B2B]/12 shadow-sm p-5 sm:p-6">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4 pb-3 border-b border-[#2B2B2B]/15">
          <h3 className="text-base sm:text-lg font-black text-[#1E2D4D]">
            {isId ? 'Kesiapan Stasiun Sebelum Bilik Dibuka' : 'Station Readiness Checklist'}
          </h3>
          <Link href="/portal/settings" className="text-xs font-black text-[#D12730] hover:underline flex items-center gap-1">
            <span>{isId ? 'Ubah Konfigurasi' : 'Configure'}</span>
            <ChevronRight className="w-4 h-4" />
          </Link>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-4 text-xs">
          {/* Payment Readiness */}
          <div className="p-4 rounded-xl bg-[#FAF7F0] border border-[#2B2B2B]/20 space-y-1.5">
            <span className="font-mono text-[10px] font-black uppercase text-[#5C6573]">
              {isId ? 'SISTEM PEMBAYARAN' : 'PAYMENT GATEWAY'}
            </span>
            <p className="font-black text-sm text-[#1E2D4D] flex items-center gap-1.5">
              {paymentReadiness?.ready ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-amber-600 shrink-0" />
              )}
              <span>
                {settings?.isPaid
                  ? `Rp ${(settings.price || 25000).toLocaleString('id-ID')} (${paymentReadiness?.mode === 'production' ? 'Live' : 'Sandbox'})`
                  : isId
                  ? 'Mode Gratis Aktif'
                  : 'Free Mode Active'}
              </span>
            </p>
            <p className="text-[11px] text-[#5C6573] leading-relaxed">
              {paymentReadiness?.ready
                ? isId
                  ? 'Konfigurasi gateway .env lengkap. Cek di halaman Pembayaran.'
                  : 'Server gateway config ready.'
                : isId
                ? 'Pastikan pengaturan server lengkap jika mode berbayar diaktifkan.'
                : 'Verify server gateway variables before enabling paid sessions.'}
            </p>
          </div>

          {/* Camera Bridge Readiness */}
          <div className="p-4 rounded-xl bg-[#FAF7F0] border border-[#2B2B2B]/20 space-y-1.5">
            <span className="font-mono text-[10px] font-black uppercase text-[#5C6573]">
              {isId ? 'KAMERA HARDWARE BRIDGE' : 'CAMERA BRIDGE'}
            </span>
            <p className="font-black text-sm text-[#1E2D4D]">
              {bridgeHealth?.camera?.connected
                ? bridgeHealth.camera.model || bridgeHealth.camera.adapter
                : bridgeHealth
                ? isId
                  ? 'Bridge Aktif · Kamera Terputus'
                  : 'Bridge Online · Camera Off'
                : isId
                ? 'Bridge Lokal (:8765) Offline'
                : 'Local Bridge (:8765) Offline'}
            </p>
            <p className="text-[11px] text-[#5C6573] leading-relaxed">
              {bridgeHealth?.camera?.is_standby_splash
                ? isId
                  ? 'Sony menampilkan standby splash Imaging Edge — cek dial AUTO & Ctrl Smartphone OFF.'
                  : 'Sony is showing Imaging Edge standby splash.'
                : bridgeHealth?.camera?.usb_mode
                ? `Mode USB: ${bridgeHealth.camera.usb_mode}`
                : isId
                ? 'Gunakan komputer bilik atau cek kabel kamera di Pengaturan.'
                : 'Run hardware bridge on booth PC to inspect external DSLR/webcam.'}
            </p>
          </div>

          {/* Printer Readiness + Live Paper Counter */}
          <div className="p-4 rounded-xl bg-[#FAF7F0] border border-[#2B2B2B]/20 space-y-2">
            <div className="flex items-center justify-between gap-2">
              <span className="font-mono text-[10px] font-black uppercase text-[#5C6573]">
                {isId ? 'PRINTER THERMAL / INKJET' : 'PRINTER SPOOLER'}
              </span>
              <span
                className={`px-2 py-0.5 rounded-full font-mono text-[10px] font-black border ${
                  paperState.remaining <= 5
                    ? 'bg-red-100 text-red-700 border-red-300'
                    : paperState.remaining <= 15
                      ? 'bg-amber-100 text-amber-800 border-amber-300'
                      : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                }`}
              >
                {isId ? `Kertas: ${paperState.remaining}/${paperState.capacity}` : `Paper: ${paperState.remaining}/${paperState.capacity}`}
              </span>
            </div>
            <p className="font-black text-sm text-[#1E2D4D]">
              {settings?.printerName || bridgeHealth?.printers?.default || (isId ? 'Belum dipilih' : 'Not selected')}
            </p>
            <div className="w-full h-1.5 rounded-full bg-[#2B2B2B]/10 overflow-hidden">
              <div
                className={`h-full rounded-full transition-all ${
                  paperState.remaining <= 5
                    ? 'bg-red-500'
                    : paperState.remaining <= 15
                      ? 'bg-amber-500'
                      : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.min(100, Math.round((paperState.remaining / Math.max(1, paperState.capacity)) * 100))}%` }}
              />
            </div>
            <p className="text-[11px] text-[#5C6573] leading-relaxed">
              {paperState.remaining <= 5
                ? (isId ? 'Segera isi ulang kertas printer!' : 'Refill printer paper immediately!')
                : settings?.silentPrintEnabled
                  ? isId
                    ? `Cetak langsung aktif (${settings.printerCopies || 1} lembar).`
                    : `Silent print enabled (${settings.printerCopies || 1} copies).`
                  : isId
                    ? 'Cetak manual sesuai kebutuhan petugas.'
                    : 'Manual print on staff demand.'}
            </p>
            <div className="flex flex-wrap items-center gap-1.5 pt-1">
              <button
                type="button"
                onClick={() => setPaperState(setPaperCount(100, 100))}
                className="px-2 py-1 rounded-lg bg-white border border-[#2B2B2B]/15 hover:border-[#425D9A] text-[10px] font-black text-[#1E2D4D] cursor-pointer"
              >
                Reset 100
              </button>
              <button
                type="button"
                onClick={() => setPaperState(addPaperSheets(50))}
                className="px-2 py-1 rounded-lg bg-white border border-[#2B2B2B]/15 hover:border-[#425D9A] text-[10px] font-black text-[#1E2D4D] cursor-pointer"
              >
                +50
              </button>
              <button
                type="button"
                onClick={() => setPaperState(setPaperCount(50, 50))}
                className="px-2 py-1 rounded-lg bg-white border border-[#2B2B2B]/15 hover:border-[#425D9A] text-[10px] font-black text-[#1E2D4D] cursor-pointer"
              >
                Pack 50
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Recent 5 Sessions (Mobile Cards + Desktop Table) */}
      <section className="bg-white rounded-2xl border border-[#2B2B2B]/12 p-5 sm:p-6 shadow-sm">
        <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
          <h3 className="text-base font-black text-[#1E2D4D] flex items-center gap-2">
            <History className="w-5 h-5 text-[#D12730]" />
            <span>{isId ? '5 Sesi Photobooth Terkini' : 'Recent Photo Sessions'}</span>
          </h3>
          <Link
            href="/portal/sessions"
            className="text-xs font-black text-[#1E2D4D] hover:text-[#D12730] flex items-center gap-1"
          >
            <span>{isId ? 'Lihat Semua Sesi' : 'View All Sessions'}</span>
            <ChevronRight className="w-4 h-4" />
          </Link>
        </div>

        {/* Mobile Card View */}
        <div className="md:hidden space-y-3">
          {history.length === 0 ? (
            <p className="py-6 text-center text-xs text-[#5C6573]">
              {isId ? 'Belum ada riwayat sesi foto.' : 'No photo sessions yet.'}
            </p>
          ) : (
            history.slice(0, 5).map((item) => (
              <div
                key={item.id}
                className="p-3.5 rounded-xl bg-white border border-[#2B2B2B]/20 space-y-2"
              >
                <div className="flex items-start justify-between gap-2">
                  <div className="min-w-0">
                    <p className="text-xs font-black text-[#1E2D4D] truncate">{item.event.title}</p>
                    <p className="text-[11px] text-[#5C6573]">
                      {new Date(item.createdAt).toLocaleString('id-ID', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </p>
                  </div>
                  <span
                    className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                      item.isUnlocked
                        ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                        : 'bg-gray-100 text-gray-600 border border-gray-300'
                    }`}
                  >
                    {item.isUnlocked ? 'Terklaim' : 'Belum'}
                  </span>
                </div>
                <div className="flex items-center justify-between pt-2 border-t border-[#2B2B2B]/10 text-[11px]">
                  <span className="font-mono text-[#5C6573] truncate max-w-[160px]">{item.sessionId}</span>
                  <button
                    type="button"
                    onClick={() => void handleReprint(item.sessionId)}
                    disabled={reprintingId === item.sessionId}
                    className="px-2.5 py-1 rounded-lg border border-[#2B2B2B]/14 bg-[#FFD100] text-[#1E2D4D] font-black flex items-center gap-1"
                  >
                    <Printer className="w-3 h-3" />
                    <span>{item.printCount}x · Cetak</span>
                  </button>
                </div>
              </div>
            ))
          )}
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="border-b border-[#2B2B2B]/10 text-[11px] font-black uppercase text-[#5C6573]">
                <th className="py-2.5 px-3">{isId ? 'Waktu' : 'Date'}</th>
                <th className="py-2.5 px-3">{isId ? 'Acara' : 'Event'}</th>
                <th className="py-2.5 px-3">{isId ? 'ID Sesi' : 'Session ID'}</th>
                <th className="py-2.5 px-3">{isId ? 'Status Klaim' : 'Claim'}</th>
                <th className="py-2.5 px-3 text-right">{isId ? 'Aksi Cetak' : 'Reprint'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#233958]/10 font-bold">
              {history.length === 0 ? (
                <tr>
                  <td colSpan={5} className="py-8 text-center text-[#5C6573]">
                    {isId ? 'Belum ada riwayat sesi foto.' : 'No photo sessions recorded yet.'}
                  </td>
                </tr>
              ) : (
                history.slice(0, 5).map((item) => (
                  <tr key={item.id} className="hover:bg-[#FAF7F0]/50 transition-colors">
                    <td className="py-3 px-3 text-[#5C6573] whitespace-nowrap">
                      {new Date(item.createdAt).toLocaleString('id-ID', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="py-3 px-3 text-[#1E2D4D]">{item.event.title}</td>
                    <td className="py-3 px-3 font-mono text-[11px] text-[#5C6573]">{item.sessionId}</td>
                    <td className="py-3 px-3">
                      <span
                        className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                          item.isUnlocked
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : 'bg-gray-100 text-gray-600 border border-gray-300'
                        }`}
                      >
                        {item.isUnlocked ? 'Data Terisi' : 'Belum Dibuka'}
                      </span>
                    </td>
                    <td className="py-3 px-3 text-right">
                      <button
                        type="button"
                        onClick={() => void handleReprint(item.sessionId)}
                        disabled={reprintingId === item.sessionId}
                        className="px-3 py-1.5 rounded-lg border border-[#2B2B2B]/14 bg-[#FFD100] hover:bg-[#F2C600] text-[#1E2D4D] font-black text-[11px] inline-flex items-center gap-1 shadow-2xs cursor-pointer disabled:opacity-50"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>
                          {reprintingId === item.sessionId
                            ? isId
                              ? 'Mencetak…'
                              : 'Printing…'
                            : `${item.printCount}x · ${isId ? 'Cetak Ulang' : 'Reprint'}`}
                        </span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}

export default function StaffPortalOverviewPage() {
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
      titleId="Ringkasan & Status Bilik"
      titleEn="Station Overview & Status"
      subtitleId="Pantau sesi, omzet pembayaran, kamera Sony A6000, & kesiapan printer"
      subtitleEn="Monitor sessions, payments, camera hardware, & printer readiness"
      onRefresh={handleRefresh}
      refreshing={refreshing}
    >
      {({ settings, isId }) => (
        <PortalOverviewContent
          settings={settings}
          isId={isId}
          refreshTrigger={refreshTrigger}
          onRegisterRefresh={registerRefresh}
        />
      )}
    </AdminPortalShell>
  );
}
