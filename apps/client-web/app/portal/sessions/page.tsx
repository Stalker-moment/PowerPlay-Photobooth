'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { History, Printer, Search, Sparkles, AlertCircle, Camera } from 'lucide-react';
import AdminPortalShell from '../../../components/admin/AdminPortalShell';
import { dispatchAdminSessionReprint } from '../../../components/admin/adminBridgeHelpers';
import {
  BoothSessionHistoryItem,
  BoothSettingsData,
  getBoothHistory,
} from '../../../lib/api';

function PortalSessionsContent({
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
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [searchQuery, setSearchQuery] = useState('');
  const [claimFilter, setClaimFilter] = useState<'ALL' | 'CLAIMED' | 'UNCLAIMED'>('ALL');
  const [reprintingId, setReprintingId] = useState<string | null>(null);
  const [reprintMsg, setReprintMsg] = useState<string | null>(null);
  const reprintBusyRef = useRef(false);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await getBoothHistory();
      setHistory(items || []);
    } catch {
      setError(isId ? 'Gagal memuat riwayat sesi foto.' : 'Could not load session history.');
    } finally {
      setLoading(false);
    }
  }, [isId]);

  useEffect(() => {
    onRegisterRefresh(loadHistory);
  }, [loadHistory, onRegisterRefresh]);

  useEffect(() => {
    void loadHistory();
  }, [loadHistory, refreshTrigger]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return history.filter((item) => {
      if (claimFilter === 'CLAIMED' && !item.isUnlocked) return false;
      if (claimFilter === 'UNCLAIMED' && item.isUnlocked) return false;
      if (!q) return true;
      return (
        item.sessionId.toLowerCase().includes(q) ||
        (item.event?.title && item.event.title.toLowerCase().includes(q)) ||
        (item.lead?.name && item.lead.name.toLowerCase().includes(q))
      );
    });
  }, [history, searchQuery, claimFilter]);

  const handleReprint = async (sessionId: string) => {
    if (reprintBusyRef.current) return;
    reprintBusyRef.current = true;
    setReprintingId(sessionId);
    setReprintMsg(null);
    try {
      const msg = await dispatchAdminSessionReprint(sessionId, settings?.printerName, isId);
      setReprintMsg(msg);
      await loadHistory();
      setTimeout(() => setReprintMsg(null), 4000);
    } catch (err: any) {
      setReprintMsg(err?.message || (isId ? 'Gagal mencetak ulang.' : 'Reprint failed.'));
    } finally {
      reprintBusyRef.current = false;
      setReprintingId(null);
    }
  };

  return (
    <div className="space-y-5">
      {error && (
        <div role="alert" className="rounded-2xl border-2 border-red-400 bg-red-50 p-4 flex items-center justify-between text-xs font-bold text-red-900">
          <div className="flex items-center gap-2">
            <AlertCircle className="w-4 h-4 shrink-0" />
            <span>{error}</span>
          </div>
          <button type="button" onClick={() => void loadHistory()} className="underline font-black">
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

      {/* Search & Filter Toolbar */}
      <div className="bg-white p-4 rounded-2xl border border-[#2B2B2B]/12 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {([
            ['ALL', isId ? 'Semua' : 'All'],
            ['CLAIMED', isId ? 'Sudah Diklaim' : 'Claimed'],
            ['UNCLAIMED', isId ? 'Belum Dibuka' : 'Unclaimed'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setClaimFilter(key)}
              className={`px-3.5 py-2 rounded-xl border border-[#2B2B2B]/12 text-xs font-black transition-all cursor-pointer ${
                claimFilter === key
                  ? 'bg-[#425D9A] text-white shadow-2xs'
                  : 'bg-[#FAF7F0] text-[#1E2D4D] hover:bg-white'
              }`}
            >
              {label}
            </button>
          ))}
          <span className="text-xs font-mono font-bold text-[#5C6573] ml-1">
            ({filtered.length})
          </span>
        </div>

        <div className="relative w-full lg:w-80">
          <Search className="w-4 h-4 text-[#5C6573] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            aria-label={isId ? 'Cari sesi atau nama peserta' : 'Search sessions or guest names'}
            placeholder={isId ? 'Cari ID sesi, acara, atau nama…' : 'Search session ID, event, or name…'}
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            className="w-full pl-9 pr-3 py-2 bg-white border border-[#2B2B2B]/12 rounded-xl text-xs font-bold text-[#1E2D4D] focus:outline-none"
          />
        </div>
      </div>

      {/* Mobile Cards (< md) */}
      <div className="md:hidden space-y-3">
        {loading ? (
          <div className="p-8 text-center text-xs font-bold text-[#5C6573] bg-white rounded-2xl border border-[#2B2B2B]/12">
            {isId ? 'Memuat riwayat sesi…' : 'Loading sessions…'}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-xs font-bold text-[#5C6573] bg-white rounded-2xl border border-[#2B2B2B]/12">
            {isId ? 'Tidak ada sesi yang cocok.' : 'No matching sessions.'}
          </div>
        ) : (
          filtered.map((item) => (
            <div
              key={item.id}
              className="bg-white rounded-2xl border border-[#2B2B2B]/12 p-4 shadow-sm space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="text-sm font-black text-[#1E2D4D] truncate">{item.event.title}</p>
                  <p className="text-[11px] font-bold text-[#5C6573]">
                    {new Date(item.createdAt).toLocaleString('id-ID', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </p>
                </div>
                <span
                  className={`px-2.5 py-1 rounded-full text-[10px] font-black shrink-0 ${
                    item.isUnlocked
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-400'
                      : 'bg-gray-100 text-gray-700 border border-gray-300'
                  }`}
                >
                  {item.isUnlocked ? 'Data Terisi' : 'Belum Dibuka'}
                </span>
              </div>

              <div className="bg-[#FAF7F0] rounded-xl p-2.5 text-[11px] space-y-1 border border-[#2B2B2B]/15">
                <p className="font-mono text-[#1E2D4D] break-all">{item.sessionId}</p>
                <p className="text-[#5C6573] font-bold">
                  {item.layout} · {item.style} · {item.mode === 'MODEL_1' ? 'Burst' : 'Guided'}
                </p>
                {item.lead?.name && (
                  <p className="font-black text-[#1E2D4D]">
                    Peserta: {item.lead.name} ({item.lead.phone || item.lead.email})
                  </p>
                )}
              </div>

              <div className="flex items-center justify-between pt-1">
                <span className="text-xs font-black text-[#1E2D4D] flex items-center gap-1.5">
                  <Camera className="w-3.5 h-3.5 text-[#D12730]" />
                  <span>{item.printCount}x {isId ? 'dicetak' : 'printed'}</span>
                </span>
                <button
                  type="button"
                  onClick={() => void handleReprint(item.sessionId)}
                  disabled={reprintingId === item.sessionId}
                  className="px-4 py-2 rounded-xl border border-[#2B2B2B]/12 bg-[#FFD100] hover:bg-[#F2C600] text-[#1E2D4D] font-black text-xs shadow-2xs flex items-center gap-1.5 disabled:opacity-50"
                >
                  <Printer className="w-3.5 h-3.5" />
                  <span>{reprintingId === item.sessionId ? 'Mencetak…' : 'Cetak Ulang'}</span>
                </button>
              </div>
            </div>
          ))
        )}
      </div>

      {/* Desktop Table (>= md) */}
      <div className="hidden md:block bg-white rounded-2xl border border-[#2B2B2B]/12 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-[#FFD100] border-b border-[#2B2B2B]/10 text-[11px] font-black uppercase text-[#1E2D4D]">
                <th className="py-3.5 px-4">{isId ? 'Waktu' : 'Date & Time'}</th>
                <th className="py-3.5 px-4">{isId ? 'Acara & Format' : 'Event & Format'}</th>
                <th className="py-3.5 px-4">{isId ? 'ID Sesi' : 'Session ID'}</th>
                <th className="py-3.5 px-4">{isId ? 'Peserta / Klaim' : 'Participant / Claim'}</th>
                <th className="py-3.5 px-4 text-center">{isId ? 'Cetak' : 'Prints'}</th>
                <th className="py-3.5 px-4 text-right">{isId ? 'Aksi' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#233958]/10 font-bold">
              {loading ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#5C6573]">
                    {isId ? 'Memuat riwayat sesi…' : 'Loading sessions…'}
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={6} className="py-10 text-center text-[#5C6573]">
                    {isId ? 'Tidak ada sesi yang cocok dengan filter.' : 'No sessions match filter.'}
                  </td>
                </tr>
              ) : (
                filtered.map((item) => (
                  <tr key={item.id} className="hover:bg-[#FAF7F0]/50 transition-colors">
                    <td className="py-3.5 px-4 text-[#5C6573] whitespace-nowrap">
                      {new Date(item.createdAt).toLocaleString('id-ID', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="py-3.5 px-4">
                      <p className="text-[#1E2D4D] font-black">{item.event.title}</p>
                      <p className="text-[11px] text-[#5C6573] font-mono">
                        {item.layout} · {item.style}
                      </p>
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-[#5C6573] max-w-[200px] break-all">
                      {item.sessionId}
                    </td>
                    <td className="py-3.5 px-4">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                          item.isUnlocked
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                            : 'bg-gray-100 text-gray-600 border border-gray-300'
                        }`}
                      >
                        {item.isUnlocked ? 'Data Terisi' : 'Belum Dibuka'}
                      </span>
                      {item.lead?.name && (
                        <p className="text-[11px] text-[#1E2D4D] mt-1">{item.lead.name}</p>
                      )}
                    </td>
                    <td className="py-3.5 px-4 text-center font-black text-[#1E2D4D]">
                      {item.printCount}x
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      <button
                        type="button"
                        onClick={() => void handleReprint(item.sessionId)}
                        disabled={reprintingId === item.sessionId}
                        className="px-3.5 py-2 rounded-xl border border-[#2B2B2B]/12 bg-[#FFD100] hover:bg-[#F2C600] text-[#1E2D4D] font-black text-[11px] shadow-2xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                      >
                        <Printer className="w-3.5 h-3.5" />
                        <span>
                          {reprintingId === item.sessionId
                            ? isId
                              ? 'Mencetak…'
                              : 'Printing…'
                            : isId
                            ? 'Cetak Ulang'
                            : 'Reprint'}
                        </span>
                      </button>
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

export default function PortalSessionsPage() {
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
      titleId="Riwayat Sesi & Cetak Ulang"
      titleEn="Sessions & Print History"
      subtitleId="Telusuri hasil jepretan bilik foto dan kirim cetak ulang ke printer"
      subtitleEn="Browse booth sessions and dispatch reprints to the hardware spooler"
      onRefresh={handleRefresh}
      refreshing={refreshing}
    >
      {({ settings, isId }) => (
        <PortalSessionsContent
          settings={settings}
          isId={isId}
          refreshTrigger={refreshTrigger}
          onRegisterRefresh={registerRefresh}
        />
      )}
    </AdminPortalShell>
  );
}
