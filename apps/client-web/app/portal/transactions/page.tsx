'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  CreditCard,
  Search,
  RefreshCw,
  AlertCircle,
  CheckCircle2,
  Clock,
  Sparkles,
} from 'lucide-react';
import AdminPortalShell from '../../../components/admin/AdminPortalShell';
import {
  checkPaymentStatus,
  getPaymentReadiness,
  getPaymentTransactions,
  PaymentReadiness,
  PaymentTransactionItem,
} from '../../../lib/api';

function PortalTransactionsContent({
  isId,
  refreshTrigger,
  onRegisterRefresh,
}: {
  isId: boolean;
  refreshTrigger: number;
  onRegisterRefresh: (fn: () => Promise<void>) => void;
}) {
  const [transactions, setTransactions] = useState<PaymentTransactionItem[]>([]);
  const [summary, setSummary] = useState({ totalRevenue: 0, totalTransactions: 0, paidCount: 0 });
  const [readiness, setReadiness] = useState<PaymentReadiness | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<'ALL' | 'PAID' | 'PENDING' | 'EXPIRED'>('ALL');
  const [searchQuery, setSearchQuery] = useState('');
  const [checkingOrderId, setCheckingOrderId] = useState<string | null>(null);
  const [statusNotice, setStatusNotice] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const [txRes, readyRes] = await Promise.all([
        getPaymentTransactions(),
        getPaymentReadiness().catch(() => null),
      ]);
      setTransactions(txRes.transactions || []);
      setSummary({
        totalRevenue: txRes.totalRevenue || 0,
        totalTransactions: txRes.totalTransactions || 0,
        paidCount: txRes.paidCount || 0,
      });
      setReadiness(readyRes);
    } catch {
      setError(isId ? 'Gagal memuat daftar pembayaran.' : 'Failed to load payment records.');
    } finally {
      setLoading(false);
    }
  }, [isId]);

  useEffect(() => {
    onRegisterRefresh(loadData);
  }, [loadData, onRegisterRefresh]);

  useEffect(() => {
    void loadData();
  }, [loadData, refreshTrigger]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return transactions.filter((tx) => {
      const matchFilter = filter === 'ALL' || tx.status === filter;
      const matchSearch =
        !q ||
        tx.orderId.toLowerCase().includes(q) ||
        tx.sessionId.toLowerCase().includes(q) ||
        (tx.payerEmail && tx.payerEmail.toLowerCase().includes(q));
      return matchFilter && matchSearch;
    });
  }, [transactions, filter, searchQuery]);

  const pendingCount = useMemo(
    () => transactions.filter((tx) => tx.status === 'PENDING').length,
    [transactions]
  );

  const handleCheckOrder = async (tx: PaymentTransactionItem) => {
    setCheckingOrderId(tx.orderId);
    setStatusNotice(null);
    try {
      const res = await checkPaymentStatus(tx.orderId, tx.sessionId);
      setStatusNotice(
        isId
          ? `Order ${tx.orderId}: status terbaru ${res.status}.`
          : `Order ${tx.orderId}: latest status is ${res.status}.`
      );
      await loadData();
    } catch {
      setStatusNotice(
        isId
          ? `Gagal memeriksa status order ${tx.orderId}.`
          : `Could not query status for ${tx.orderId}.`
      );
    } finally {
      setCheckingOrderId(null);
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
          <button type="button" onClick={() => void loadData()} className="underline font-black">
            {isId ? 'Coba lagi' : 'Try again'}
          </button>
        </div>
      )}

      {statusNotice && (
        <div className="p-4 rounded-2xl border border-[#2B2B2B]/12 bg-white text-xs font-bold flex items-center gap-2 shadow-sm">
          <Sparkles className="w-4 h-4 text-[#D12730] shrink-0" />
          <span>{statusNotice}</span>
        </div>
      )}

      {/* Top 3 Financial KPIs */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <div className="bg-white p-5 rounded-2xl border border-[#2B2B2B]/12 shadow-sm">
          <span className="text-[11px] font-mono font-black uppercase text-[#5C6573]">
            {isId ? 'TOTAL PEMASUKAN LUNAS' : 'SETTLED REVENUE'}
          </span>
          <p className="text-2xl sm:text-3xl font-black text-[#1E2D4D] mt-2">
            Rp {summary.totalRevenue.toLocaleString('id-ID')}
          </p>
          <p className="text-[11px] font-bold text-emerald-800 mt-1 flex items-center gap-1">
            <CheckCircle2 className="w-3.5 h-3.5" />
            <span>{summary.paidCount} {isId ? 'transaksi berhasil' : 'paid orders'}</span>
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#2B2B2B]/12 shadow-sm">
          <span className="text-[11px] font-mono font-black uppercase text-[#5C6573]">
            {isId ? 'MENUNGGU PEMBAYARAN' : 'PENDING ORDERS'}
          </span>
          <p className="text-2xl sm:text-3xl font-black text-[#1E2D4D] mt-2">{pendingCount}</p>
          <p className="text-[11px] font-bold text-amber-800 mt-1 flex items-center gap-1">
            <Clock className="w-3.5 h-3.5" />
            <span>{isId ? 'Dapat dicek ulang manual' : 'Can be queried manually'}</span>
          </p>
        </div>

        <div className="bg-white p-5 rounded-2xl border border-[#2B2B2B]/12 shadow-sm">
          <span className="text-[11px] font-mono font-black uppercase text-[#5C6573]">
            {isId ? 'LINGKUNGAN GATEWAY (.ENV)' : 'GATEWAY ENVIRONMENT (.ENV)'}
          </span>
          <p className="text-xl font-black text-[#1E2D4D] mt-2 uppercase">
            {readiness?.mode === 'production' ? 'Production · Live' : 'Sandbox · Uji Coba'}
          </p>
          <p className="text-[11px] font-bold text-[#5C6573] mt-1">
            {readiness?.ready
              ? isId
                ? 'Konfigurasi server aktif & siap.'
                : 'Server configuration ready.'
              : isId
              ? 'Konfigurasi server belum lengkap.'
              : 'Configuration incomplete.'}
          </p>
        </div>
      </div>

      {/* Filter & Search Bar */}
      <div className="bg-white p-4 rounded-2xl border border-[#2B2B2B]/12 shadow-sm flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2">
          {([
            ['ALL', isId ? 'Semua' : 'All'],
            ['PAID', 'LUNAS'],
            ['PENDING', isId ? 'Menunggu' : 'Pending'],
            ['EXPIRED', isId ? 'Kedaluwarsa' : 'Expired'],
          ] as const).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`px-3.5 py-2 rounded-xl border border-[#2B2B2B]/12 text-xs font-black transition-all cursor-pointer ${
                filter === key
                  ? 'bg-[#425D9A] text-white shadow-2xs'
                  : 'bg-[#FAF7F0] text-[#1E2D4D] hover:bg-white'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative w-full lg:w-80">
          <Search className="w-4 h-4 text-[#5C6573] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="text"
            aria-label={isId ? 'Cari order atau email' : 'Search order ID or email'}
            placeholder={isId ? 'Cari Order ID, Sesi, atau Email…' : 'Search Order ID, Session, or Email…'}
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
            {isId ? 'Memuat transaksi…' : 'Loading transactions…'}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-xs font-bold text-[#5C6573] bg-white rounded-2xl border border-[#2B2B2B]/12">
            {isId ? 'Belum ada transaksi yang sesuai filter.' : 'No matching transactions.'}
          </div>
        ) : (
          filtered.map((tx) => (
            <div
              key={tx.id}
              className="bg-white rounded-2xl border border-[#2B2B2B]/12 p-4 shadow-sm space-y-3"
            >
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <p className="font-mono text-xs font-black text-[#1E2D4D] break-all">{tx.orderId}</p>
                  <p className="text-[11px] text-[#5C6573] font-bold">
                    {new Date(tx.createdAt).toLocaleString('id-ID', {
                      dateStyle: 'medium',
                      timeStyle: 'short',
                    })}
                  </p>
                </div>
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                    tx.status === 'PAID'
                      ? 'bg-emerald-100 text-emerald-800 border border-emerald-400'
                      : tx.status === 'PENDING'
                      ? 'bg-amber-100 text-amber-800 border border-amber-400'
                      : 'bg-gray-100 text-gray-600 border border-gray-300'
                  }`}
                >
                  {tx.status === 'PAID' ? 'LUNAS' : tx.status === 'PENDING' ? 'MENUNGGU' : 'KEDALUWARSA'}
                </span>
              </div>

              <div className="flex items-center justify-between bg-[#FAF7F0] px-3 py-2 rounded-xl border border-[#2B2B2B]/15">
                <span className="text-xs font-black text-[#1E2D4D]">
                  Rp {tx.amount.toLocaleString('id-ID')}
                </span>
                <span className="text-[11px] font-bold text-[#5C6573]">
                  {tx.metadata?.channel === 'snap' ? 'Digital' : 'QRIS'} ·{' '}
                  {tx.provider.endsWith('PRODUCTION') ? 'Live' : 'Sandbox'}
                </span>
              </div>

              {tx.status === 'PENDING' && (
                <button
                  type="button"
                  onClick={() => void handleCheckOrder(tx)}
                  disabled={checkingOrderId === tx.orderId}
                  className="w-full py-2 rounded-xl border border-[#2B2B2B]/12 bg-[#FFD100] text-[#1E2D4D] font-black text-xs flex items-center justify-center gap-1.5"
                >
                  <RefreshCw className={`w-3.5 h-3.5 ${checkingOrderId === tx.orderId ? 'animate-spin' : ''}`} />
                  <span>{isId ? 'Periksa Status Pembayaran' : 'Query Payment Status'}</span>
                </button>
              )}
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
                <th className="py-3.5 px-4">Order ID</th>
                <th className="py-3.5 px-4">{isId ? 'Waktu' : 'Date'}</th>
                <th className="py-3.5 px-4">{isId ? 'ID Sesi' : 'Session'}</th>
                <th className="py-3.5 px-4">{isId ? 'Nominal' : 'Amount'}</th>
                <th className="py-3.5 px-4">{isId ? 'Metode & Mode' : 'Method & Env'}</th>
                <th className="py-3.5 px-4 text-center">Status</th>
                <th className="py-3.5 px-4 text-right">{isId ? 'Aksi' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#233958]/10 font-bold">
              {loading ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[#5C6573]">
                    {isId ? 'Memuat transaksi…' : 'Loading transactions…'}
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={7} className="py-10 text-center text-[#5C6573]">
                    {isId ? 'Belum ada transaksi yang sesuai filter.' : 'No matching transactions.'}
                  </td>
                </tr>
              ) : (
                filtered.map((tx) => (
                  <tr key={tx.id} className="hover:bg-[#FAF7F0]/50 transition-colors">
                    <td className="py-3.5 px-4 font-mono text-[11px] text-[#1E2D4D] font-black">
                      {tx.orderId}
                    </td>
                    <td className="py-3.5 px-4 text-[#5C6573] whitespace-nowrap">
                      {new Date(tx.createdAt).toLocaleString('id-ID', {
                        dateStyle: 'short',
                        timeStyle: 'short',
                      })}
                    </td>
                    <td className="py-3.5 px-4 font-mono text-[11px] text-[#5C6573] max-w-[180px] truncate">
                      {tx.sessionId}
                    </td>
                    <td className="py-3.5 px-4 font-black text-[#1E2D4D] whitespace-nowrap">
                      Rp {tx.amount.toLocaleString('id-ID')}
                    </td>
                    <td className="py-3.5 px-4 text-[#5C6573]">
                      {tx.metadata?.channel === 'snap' ? 'Digital' : 'QRIS'} ·{' '}
                      {tx.provider.endsWith('PRODUCTION')
                        ? 'Live'
                        : tx.provider.endsWith('SANDBOX')
                        ? 'Sandbox'
                        : isId
                        ? 'Legacy'
                        : 'Legacy'}
                    </td>
                    <td className="py-3.5 px-4 text-center">
                      <span
                        className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                          tx.status === 'PAID'
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-400'
                            : tx.status === 'PENDING'
                            ? 'bg-amber-100 text-amber-800 border border-amber-400'
                            : 'bg-gray-100 text-gray-600 border border-gray-300'
                        }`}
                      >
                        {tx.status === 'PAID' ? 'LUNAS' : tx.status === 'PENDING' ? 'MENUNGGU' : 'KEDALUWARSA'}
                      </span>
                    </td>
                    <td className="py-3.5 px-4 text-right">
                      {tx.status === 'PENDING' ? (
                        <button
                          type="button"
                          onClick={() => void handleCheckOrder(tx)}
                          disabled={checkingOrderId === tx.orderId}
                          className="px-3 py-1.5 rounded-xl border border-[#2B2B2B]/14 bg-[#FFD100] hover:bg-[#F2C600] text-[#1E2D4D] font-black text-[11px] inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw className={`w-3 h-3 ${checkingOrderId === tx.orderId ? 'animate-spin' : ''}`} />
                          <span>{isId ? 'Cek Status' : 'Check'}</span>
                        </button>
                      ) : (
                        <span className="text-[11px] text-[#5C6573]">—</span>
                      )}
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

export default function PortalTransactionsPage() {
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
      titleId="Pembayaran & Rekap"
      titleEn="Payments & Ledger"
      subtitleId="Pantau status pembayaran sesi photobooth dan periksa transaksi tertunda"
      subtitleEn="Monitor booth payment settlements and manually verify pending orders"
      onRefresh={handleRefresh}
      refreshing={refreshing}
    >
      {({ isId }) => (
        <PortalTransactionsContent
          isId={isId}
          refreshTrigger={refreshTrigger}
          onRegisterRefresh={registerRefresh}
        />
      )}
    </AdminPortalShell>
  );
}
