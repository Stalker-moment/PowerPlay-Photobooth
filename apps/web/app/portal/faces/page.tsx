'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  ScanFace,
  Search,
  Download,
  Phone,
  Mail,
  UserCheck,
  UserX,
  Images,
  ExternalLink,
  X,
  CheckCircle2,
  Clock,
  Sparkles,
  SlidersHorizontal,
  AlertCircle,
  Users,
  Tag,
  Unlink,
  Loader2,
  IdCard,
  Check,
} from 'lucide-react';
import AdminPortalShell from '../../../components/admin/AdminPortalShell';
import {
  API_BASE,
  getAdminFaceIndexReport,
  assignFaceIndexToLanyard,
  unassignFaceIndex,
  AdminFaceIndexResponse,
  AdminFaceIndexRecord,
  AdminLanyardParticipantOption,
} from '../../../lib/api';

function formatDateTime(iso: string | null | undefined, isId: boolean): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(isId ? 'id-ID' : 'en-GB', {
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

function buildWhatsAppHref(phone: string | null | undefined): string | null {
  if (!phone) return null;
  let digits = phone.replace(/\D/g, '');
  if (!digits) return null;
  if (digits.startsWith('0')) digits = `62${digits.slice(1)}`;
  else if (!digits.startsWith('62') && digits.length >= 9) digits = `62${digits}`;
  return `https://wa.me/${digits}`;
}

function csvCell(val: unknown): string {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  return `"${s.replace(/"/g, '""')}"`;
}

export default function PortalFaceIndexPage() {
  const [data, setData] = useState<AdminFaceIndexResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [eventSlug, setEventSlug] = useState<string>('');
  const [threshold, setThreshold] = useState<number>(0.48);
  const [statusFilter, setStatusFilter] = useState<'ALL' | 'IDENTIFIED_SEARCHED' | 'IDENTIFIED' | 'UNIDENTIFIED'>('ALL');
  const [search, setSearch] = useState('');
  const [activeRecord, setActiveRecord] = useState<AdminFaceIndexRecord | null>(null);
  const [lanyardQuery, setLanyardQuery] = useState('');
  const [syncEmbeddingOnAssign, setSyncEmbeddingOnAssign] = useState(true);
  const [assigningParticipantId, setAssigningParticipantId] = useState<number | null>(null);
  const [unassigning, setUnassigning] = useState(false);
  const [actionFeedback, setActionFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getAdminFaceIndexReport({
        eventSlug: eventSlug || undefined,
        threshold,
      });
      setData(res);
      return res;
    } catch (err: any) {
      setError(err?.message || 'Gagal memuat laporan indeks wajah.');
      return null;
    } finally {
      setLoading(false);
    }
  }, [eventSlug, threshold]);

  const filteredLanyardParticipants = useMemo<AdminLanyardParticipantOption[]>(() => {
    const all = data?.lanyardParticipants || [];
    const q = lanyardQuery.trim().toLowerCase();
    if (!q) return all.slice(0, 40);
    return all
      .filter((p) => {
        return (
          p.name.toLowerCase().includes(q) ||
          p.nim.toLowerCase().includes(q) ||
          (p.alias || '').toLowerCase().includes(q) ||
          (p.division || '').toLowerCase().includes(q) ||
          (p.email || '').toLowerCase().includes(q)
        );
      })
      .slice(0, 40);
  }, [data?.lanyardParticipants, lanyardQuery]);

  const handleAssignToLanyard = async (record: AdminFaceIndexRecord, participant: AdminLanyardParticipantOption) => {
    if (!record.faceIds || record.faceIds.length === 0) {
      setActionFeedback({ type: 'error', message: 'Klaster ini tidak memiliki indeks wajah untuk ditandai.' });
      return;
    }
    setAssigningParticipantId(participant.id);
    setActionFeedback(null);
    try {
      const res = await assignFaceIndexToLanyard({
        faceIds: record.faceIds,
        participantId: participant.id,
        syncEmbedding: syncEmbeddingOnAssign,
      });
      const refreshed = await loadReport();
      if (refreshed) {
        const updatedRecord = refreshed.records.find(
          (r) =>
            r.participantId === participant.id ||
            (res.participant.userId && r.user?.id === res.participant.userId)
        );
        setActiveRecord(updatedRecord || null);
      } else {
        setActiveRecord(null);
      }
      setLanyardQuery('');
      setActionFeedback({
        type: 'success',
        message: `Berhasil menandai ${res.assignedCount} deteksi wajah ke ${participant.name} (${participant.nim}).`,
      });
    } catch (err: any) {
      setActionFeedback({
        type: 'error',
        message: err?.message || 'Gagal menandai wajah ke data Lanyard.',
      });
    } finally {
      setAssigningParticipantId(null);
    }
  };

  const handleUnassignManual = async (record: AdminFaceIndexRecord) => {
    const targetIds = record.assignedFaceIds?.length ? record.assignedFaceIds : record.faceIds;
    if (!targetIds || targetIds.length === 0) return;
    setUnassigning(true);
    setActionFeedback(null);
    try {
      const res = await unassignFaceIndex(targetIds);
      await loadReport();
      setActiveRecord(null);
      setActionFeedback({
        type: 'success',
        message: `Tautan manual dilepas dari ${res.unassignedCount} deteksi wajah.`,
      });
    } catch (err: any) {
      setActionFeedback({
        type: 'error',
        message: err?.message || 'Gagal melepas tautan manual.',
      });
    } finally {
      setUnassigning(false);
    }
  };

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const filteredRecords = useMemo(() => {
    const list = data?.records || [];
    const q = search.trim().toLowerCase();
    return list.filter((rec) => {
      if (statusFilter === 'IDENTIFIED_SEARCHED' && rec.status !== 'IDENTIFIED_SEARCHED') return false;
      if (statusFilter === 'IDENTIFIED' && !rec.user) return false;
      if (statusFilter === 'UNIDENTIFIED' && rec.status !== 'UNIDENTIFIED') return false;
      if (!q) return true;
      const u = rec.user;
      return (
        rec.label.toLowerCase().includes(q) ||
        (u?.name || '').toLowerCase().includes(q) ||
        (u?.email || '').toLowerCase().includes(q) ||
        (u?.phoneNumber || '').toLowerCase().includes(q) ||
        (u?.nim || '').toLowerCase().includes(q) ||
        (u?.division || '').toLowerCase().includes(q) ||
        (u?.authSource || '').toLowerCase().includes(q)
      );
    });
  }, [data, statusFilter, search]);

  const handleExportCsv = (isId: boolean) => {
    if (!filteredRecords.length) return;
    const headers = [
      'ID Klaster',
      'Status',
      'Nama',
      'Email',
      'No HP / WhatsApp',
      'Gender',
      'NIM',
      'Divisi',
      'Sumber Akun',
      'Role',
      'Jumlah Pencarian Wajah',
      'Terakhir Mencari',
      'Terakhir Login',
      'Deteksi Wajah di Event',
      'Jumlah Foto/Video Cocok',
      'Kemiripan Tertinggi (%)',
      'Contoh File',
    ];
    const rows = filteredRecords.map((rec) => {
      const u = rec.user;
      const statusLabel =
        rec.status === 'IDENTIFIED_SEARCHED'
          ? 'Teridentifikasi & Data Lengkap / Mencari'
          : rec.status === 'IDENTIFIED_REGISTERED'
          ? 'Teridentifikasi (Akun Terdaftar)'
          : 'Belum Teridentifikasi';
      return [
        rec.clusterId,
        statusLabel,
        u?.name || rec.label,
        u?.email || '',
        u?.phoneNumber || '',
        u?.gender || '',
        u?.nim || '',
        u?.division || '',
        u?.authSource || '',
        u?.role || '',
        u?.searchCount ?? 0,
        u?.lastSearchedAt ? formatDateTime(u.lastSearchedAt, isId) : '',
        u?.lastLoginAt ? formatDateTime(u.lastLoginAt, isId) : '',
        rec.faceDetectionsCount,
        rec.matchedPhotosCount,
        rec.bestSimilarity ?? '',
        rec.appearances
          .slice(0, 5)
          .map((a) => a.originalName || `#${a.mediaId}`)
          .join(' | '),
      ]
        .map(csvCell)
        .join(',');
    });
    const csvContent = `\uFEFF${[headers.map(csvCell).join(','), ...rows].join('\r\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `laporan-indeks-wajah-${eventSlug || 'semua-acara'}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <AdminPortalShell
      titleId="Indeks Wajah & Laporan Pencari"
      titleEn="Face Index & Participant Report"
      subtitleId="Pantau seluruh indeks wajah yang terekam AI di dokumentasi acara. Saat peserta masuk (Google / SSO) & mencari wajahnya, data Nama, Email, No. HP/WA, dan riwayat pencariannya otomatis terisi di sini."
      subtitleEn="Monitor all AI-recorded face indexes across event photos. When visitors sign in (Google / SSO) and search their face, their Name, Email, Phone, and search history auto-fill here."
      onRefresh={async () => {
        await loadReport();
      }}
      refreshing={loading}
    >
      {({ isId }) => {
        const s = data?.summary;
        return (
          <div className="space-y-5">
            {error && (
              <div role="alert" className="p-3.5 rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/30 text-red-800 dark:text-red-300 text-xs font-semibold flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {actionFeedback && (
              <div
                role="status"
                className={`p-3.5 rounded-xl border text-xs font-semibold flex items-center justify-between gap-2 ${
                  actionFeedback.type === 'success'
                    ? 'bg-emerald-50 dark:bg-emerald-500/15 border-emerald-200 dark:border-emerald-500/30 text-emerald-800 dark:text-emerald-300'
                    : 'bg-red-50 dark:bg-red-500/15 border-red-200 dark:border-red-500/30 text-red-800 dark:text-red-300'
                }`}
              >
                <span className="flex items-center gap-2">
                  {actionFeedback.type === 'success' ? <CheckCircle2 size={15} /> : <AlertCircle size={15} />}
                  <span>{actionFeedback.message}</span>
                </span>
                <button
                  type="button"
                  onClick={() => setActionFeedback(null)}
                  className="p-1 rounded-full hover:bg-black/10 dark:hover:bg-white/10 cursor-pointer"
                >
                  <X size={13} />
                </button>
              </div>
            )}

            {/* KPI Summary Cards */}
            <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
              <div className="bg-white dark:bg-[#1E1F22] rounded-2xl border border-[#2B2B2B]/10 dark:border-white/10 p-4 shadow-sm">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#5C6573] dark:text-[#9AA0A6]">
                  <span>{isId ? 'Wajah Terekam AI' : 'Recorded Faces'}</span>
                  <ScanFace size={15} className="text-[#174C48] dark:text-[#8BEBD3]" />
                </div>
                <p className="font-display text-2xl font-extrabold text-[#1E2D4D] dark:text-[#E3E3E3] mt-1">
                  {s?.totalRecordedFaces ?? '—'}
                </p>
                <p className="text-[11px] text-[#5C6573] dark:text-[#9AA0A6] mt-0.5">
                  {s ? (isId ? `Dari ${s.totalMediaWithFaces} foto/video · ${s.totalUniqueClusters} klaster` : `Across ${s.totalMediaWithFaces} items · ${s.totalUniqueClusters} clusters`) : '…'}
                </p>
              </div>

              <div className="bg-white dark:bg-[#1E1F22] rounded-2xl border border-emerald-200 dark:border-emerald-500/30 p-4 shadow-sm">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                  <span>{isId ? 'Data Lengkap / Mencari' : 'Complete / Searched'}</span>
                  <CheckCircle2 size={15} className="text-emerald-600 dark:text-emerald-400" />
                </div>
                <p className="font-display text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 mt-1">
                  {s?.identifiedWithProfileCount ?? '—'}
                </p>
                <p className="text-[11px] text-[#5C6573] dark:text-[#9AA0A6] mt-0.5">
                  {s ? (isId ? `${s.searchedUsersCount} aktif mencari · Nama, Email & WA terisi` : `${s.searchedUsersCount} searched · Full profile`) : '…'}
                </p>
              </div>

              <div className="bg-white dark:bg-[#1E1F22] rounded-2xl border border-[#425D9A]/25 dark:border-[#8AB4F8]/30 p-4 shadow-sm">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#425D9A] dark:text-[#8AB4F8]">
                  <span>{isId ? 'Teridentifikasi Akun / Lanyard' : 'Matched Accounts / Lanyard'}</span>
                  <UserCheck size={15} className="text-[#425D9A] dark:text-[#8AB4F8]" />
                </div>
                <p className="font-display text-2xl font-extrabold text-[#1E2D4D] dark:text-[#E3E3E3] mt-1">
                  {s?.identifiedPersonsCount ?? '—'}
                </p>
                <p className="text-[11px] text-[#5C6573] dark:text-[#9AA0A6] mt-0.5">
                  {s ? (isId ? `Dari ${s.totalEnrolledUsers} akun + ${data?.lanyardParticipants?.length || 0} Lanyard` : `Of ${s.totalEnrolledUsers} accounts + ${data?.lanyardParticipants?.length || 0} Lanyard`) : '…'}
                </p>
              </div>

              <div className="bg-white dark:bg-[#1E1F22] rounded-2xl border border-[#2B2B2B]/10 dark:border-white/10 p-4 shadow-sm">
                <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#5C6573] dark:text-[#9AA0A6]">
                  <span>{isId ? 'Belum Teridentifikasi' : 'Unidentified Clusters'}</span>
                  <UserX size={15} className="text-[#84254F] dark:text-[#F48FB1]" />
                </div>
                <p className="font-display text-2xl font-extrabold text-[#84254F] dark:text-[#F48FB1] mt-1">
                  {s?.unidentifiedClustersCount ?? '—'}
                </p>
                <p className="text-[11px] text-[#5C6573] dark:text-[#9AA0A6] mt-0.5">
                  {isId ? 'Auto-crop wajah aktif · bisa tandai manual ke Lanyard' : 'Auto-cropped faces · tag manually to Lanyard'}
                </p>
              </div>
            </div>

            {/* Filter & Export Controls */}
            <section className="bg-white dark:bg-[#1E1F22] rounded-2xl border border-[#2B2B2B]/10 dark:border-white/10 shadow-sm overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-[#2B2B2B]/10 dark:border-white/10 space-y-3">
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  {/* Status Filter Pills */}
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        ['ALL', isId ? `Semua (${data?.records.length ?? 0})` : `All (${data?.records.length ?? 0})`],
                        [
                          'IDENTIFIED_SEARCHED',
                          isId
                            ? `Sudah Mencari / Data Lengkap (${s?.identifiedWithProfileCount ?? 0})`
                            : `Searched / Complete (${s?.identifiedWithProfileCount ?? 0})`,
                        ],
                        [
                          'IDENTIFIED',
                          isId
                            ? `Teridentifikasi Akun (${s?.identifiedPersonsCount ?? 0})`
                            : `Identified (${s?.identifiedPersonsCount ?? 0})`,
                        ],
                        [
                          'UNIDENTIFIED',
                          isId
                            ? `Belum Teridentifikasi (${s?.unidentifiedClustersCount ?? 0})`
                            : `Unidentified (${s?.unidentifiedClustersCount ?? 0})`,
                        ],
                      ] as const
                    ).map(([val, label]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setStatusFilter(val)}
                        className={`px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                          statusFilter === val
                            ? 'bg-[#1E2D4D] text-white'
                            : 'bg-[#FAF7F0] text-[#5C6573] hover:text-[#1E2D4D]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {/* Export CSV CTA */}
                  <button
                    type="button"
                    onClick={() => handleExportCsv(isId)}
                    disabled={!filteredRecords.length}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#174C48] hover:bg-[#113936] disabled:opacity-50 text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
                  >
                    <Download size={14} />
                    <span>{isId ? 'Unduh Laporan CSV (Excel)' : 'Export CSV Report'}</span>
                  </button>
                </div>

                {/* Search + Event Filter + Sensitivity */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                  <div className="md:col-span-5 relative">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#5C6573]" />
                    <input
                      id="face-index-search"
                      name="faceIndexSearch"
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={isId ? 'Cari nama, email, no. HP, NIM, atau divisi…' : 'Search name, email, phone, NIM…'}
                      className="w-full pl-8 pr-3 py-2 rounded-xl bg-[#FAF7F0] border border-[#2B2B2B]/12 text-xs font-medium text-[#1E2D4D] focus:bg-white focus:border-[#174C48] focus:outline-none"
                    />
                  </div>

                  <div className="md:col-span-4">
                    <select
                      id="face-index-event"
                      name="faceIndexEvent"
                      aria-label={isId ? 'Pilih acara' : 'Select event'}
                      value={eventSlug}
                      onChange={(e) => setEventSlug(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[#FAF7F0] border border-[#2B2B2B]/12 text-xs font-semibold text-[#1E2D4D] focus:outline-none cursor-pointer"
                    >
                      <option value="">{isId ? 'Semua Acara' : 'All Events'}</option>
                      {(data?.events || []).map((ev) => (
                        <option key={ev.id} value={ev.slug}>
                          {ev.title} ({ev.faceCount} wajah / {ev.mediaCount} foto)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-3 flex items-center gap-2 px-3 py-1.5 rounded-xl bg-[#FAF7F0] border border-[#2B2B2B]/10 text-xs">
                    <SlidersHorizontal size={13} className="text-[#5C6573] shrink-0" />
                    <span className="text-[11px] font-semibold text-[#5C6573] whitespace-nowrap">
                      {isId ? 'Akurasi:' : 'Match:'}
                    </span>
                    <select
                      id="face-index-threshold"
                      name="faceIndexThreshold"
                      value={threshold}
                      onChange={(e) => setThreshold(parseFloat(e.target.value))}
                      className="bg-transparent text-xs font-bold text-[#1E2D4D] focus:outline-none cursor-pointer flex-1"
                    >
                      <option value={0.38}>{isId ? 'Ketat (0.38)' : 'Strict (0.38)'}</option>
                      <option value={0.48}>{isId ? 'Seimbang (0.48)' : 'Balanced (0.48)'}</option>
                      <option value={0.58}>{isId ? 'Longgar (0.58)' : 'Broader (0.58)'}</option>
                    </select>
                  </div>
                </div>
              </div>

              {/* Face Index Table */}
              {loading ? (
                <div className="p-10 text-center text-xs font-semibold text-[#5C6573]">
                  {isId ? 'Menganalisis & mencocokkan indeks wajah dengan data pengguna…' : 'Matching recorded face indexes…'}
                </div>
              ) : filteredRecords.length === 0 ? (
                <div className="p-10 text-center text-sm text-[#5C6573]">
                  <Users size={28} className="mx-auto mb-2 opacity-40" />
                  <p className="font-semibold text-[#1E2D4D]">
                    {isId ? 'Tidak ada data indeks wajah yang cocok dengan filter.' : 'No face index records match your filter.'}
                  </p>
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="bg-[#FAF7F0] dark:bg-[#282A2E] border-b border-[#2B2B2B]/10 dark:border-white/10 text-[11px] font-bold text-[#5C6573] dark:text-[#C4C7C5]">
                      <tr>
                        <th className="py-3 pl-4 pr-3">{isId ? 'Wajah / Identitas' : 'Face / Identity'}</th>
                        <th className="py-3 px-3">{isId ? 'Status & Sumber' : 'Status & Source'}</th>
                        <th className="py-3 px-3">{isId ? 'Kontak (Email & No. HP)' : 'Contact (Email & Phone)'}</th>
                        <th className="py-3 px-3">{isId ? 'Aktivitas Cari' : 'Search Activity'}</th>
                        <th className="py-3 px-3">{isId ? 'Foto Terekam' : 'Recorded Photos'}</th>
                        <th className="py-3 pl-3 pr-4 text-right">{isId ? 'Aksi' : 'Action'}</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-[#2B2B2B]/10 dark:divide-white/10">
                      {filteredRecords.map((rec) => {
                        const u = rec.user;
                        const waHref = buildWhatsAppHref(u?.phoneNumber);
                        const cropSrc = rec.faceCropUrl ? `${API_BASE}${rec.faceCropUrl}` : null;
                        const userAvatarSrc = u?.avatarUrl
                          ? u.avatarUrl.startsWith('http')
                            ? u.avatarUrl
                            : `${API_BASE}${u.avatarUrl}`
                          : null;
                        // Prioritize crisp auto-cropped face for unidentified clusters, and show user avatar (or crop fallback) for identified
                        const primaryAvatarSrc = u
                          ? userAvatarSrc || cropSrc || (rec.representativeMedia ? `${API_BASE}${rec.representativeMedia.thumbnailUrl}` : null)
                          : cropSrc || (rec.representativeMedia ? `${API_BASE}${rec.representativeMedia.thumbnailUrl}` : null);
                        const isShowingCrop = Boolean(!u && cropSrc) || Boolean(u && !userAvatarSrc && cropSrc);
                        return (
                          <tr
                            key={rec.clusterId}
                            onClick={() => {
                              setActionFeedback(null);
                              setLanyardQuery('');
                              setActiveRecord(rec);
                            }}
                            className="hover:bg-[#FAF7F0]/75 dark:hover:bg-white/5 transition-colors cursor-pointer"
                          >
                            <td className="py-3 pl-4 pr-3">
                              <div className="flex items-center gap-3 min-w-[220px]">
                                <div className="relative shrink-0">
                                  <div
                                    className={`w-13 h-13 w-[52px] h-[52px] rounded-2xl overflow-hidden bg-[#F2ECE0] dark:bg-[#282A2E] border shrink-0 flex items-center justify-center ${
                                      isShowingCrop
                                        ? 'border-[#84254F]/40 ring-2 ring-[#84254F]/15'
                                        : 'border-[#2B2B2B]/10 dark:border-white/15'
                                    }`}
                                  >
                                    {primaryAvatarSrc ? (
                                      <img
                                        src={primaryAvatarSrc}
                                        alt={rec.label}
                                        className="w-full h-full object-cover"
                                        loading="lazy"
                                      />
                                    ) : (
                                      <ScanFace size={20} className="text-[#5C6573]" />
                                    )}
                                  </div>
                                  {u && cropSrc && userAvatarSrc && (
                                    <img
                                      src={cropSrc}
                                      alt="Crop wajah terdeteksi"
                                      title={isId ? 'Crop wajah dari foto event' : 'Auto-cropped event face'}
                                      className="w-6 h-6 rounded-full object-cover border-2 border-white shadow-sm absolute -bottom-1 -right-1 bg-[#1E1F22]"
                                      loading="lazy"
                                    />
                                  )}
                                  {isShowingCrop && (
                                    <span
                                      className="absolute -bottom-1 -right-1 px-1 py-0.2 rounded bg-[#84254F] text-white text-[8.5px] font-bold uppercase tracking-tight shadow-xs"
                                      title={isId ? 'Wajah dipotong otomatis oleh AI' : 'Auto-cropped face'}
                                    >
                                      Crop
                                    </span>
                                  )}
                                </div>
                                <div className="min-w-0">
                                  <div className="font-bold text-[#1E2D4D] dark:text-[#E3E3E3] truncate max-w-[220px] flex items-center gap-1.5">
                                    <span className="truncate">{u?.name || rec.label}</span>
                                  </div>
                                  <div className="text-[11px] text-[#5C6573] dark:text-[#9AA0A6] flex flex-wrap items-center gap-1.5 mt-0.5">
                                    {u?.nim && <span className="font-mono font-semibold text-[#174C48] dark:text-[#8BEBD3]">{u.nim}</span>}
                                    {u?.division && <span>· {u.division}</span>}
                                    {u?.gender && <span>· {u.gender}</span>}
                                    {!u && (
                                      <span className="italic text-[#84254F] dark:text-[#F48FB1]">
                                        {isId ? 'Klik "Tandai Lanyard" untuk identifikasi' : 'Click "Tag Lanyard" to identify'}
                                      </span>
                                    )}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="py-3 px-3 whitespace-nowrap">
                              <div className="flex flex-col items-start gap-1">
                                {rec.status === 'IDENTIFIED_SEARCHED' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[10.5px] font-bold">
                                    <CheckCircle2 size={11} />
                                    <span>{isId ? 'Teridentifikasi · Data Lengkap' : 'Identified · Complete'}</span>
                                  </span>
                                ) : rec.status === 'IDENTIFIED_REGISTERED' ? (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-amber-50 border border-amber-200 text-amber-800 text-[10.5px] font-bold">
                                    <Sparkles size={11} />
                                    <span>
                                      {rec.manuallyAssigned
                                        ? isId
                                          ? 'Ditandai Manual · Lanyard'
                                          : 'Manually Tagged · Lanyard'
                                        : isId
                                        ? 'Teridentifikasi · Data Lanyard/Akun'
                                        : 'Identified · Account/Lanyard'}
                                    </span>
                                  </span>
                                ) : (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[#F1F3F4] border border-[#2B2B2B]/15 text-[#5C6573] text-[10.5px] font-bold">
                                    <UserX size={11} />
                                    <span>{isId ? 'Belum Teridentifikasi' : 'Unidentified'}</span>
                                  </span>
                                )}
                                {rec.manuallyAssigned && rec.status === 'IDENTIFIED_SEARCHED' && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-[#174C48]/10 text-[#174C48] dark:text-[#8BEBD3] text-[9.5px] font-bold">
                                    <Tag size={9.5} />
                                    <span>{isId ? 'Termasuk Tautan Manual' : 'Manual Tag Linked'}</span>
                                  </span>
                                )}
                                {(rec.selfConfirmedCount ?? 0) > 0 && (
                                  <span className="inline-flex items-center gap-1 px-1.5 py-0.5 rounded bg-emerald-500/15 text-emerald-700 dark:text-emerald-300 text-[9.5px] font-bold">
                                    <Check size={9.5} />
                                    <span>{isId ? `${rec.selfConfirmedCount}× Tag Mandiri User` : `${rec.selfConfirmedCount}× Self-Tagged`}</span>
                                  </span>
                                )}
                                {u && (
                                  <span className="text-[10.5px] text-[#5C6573] font-medium">
                                    {u.authSource} · {u.role}
                                  </span>
                                )}
                              </div>
                            </td>

                            <td className="py-3 px-3" onClick={(e) => e.stopPropagation()}>
                              {u ? (
                                <div className="space-y-1 min-w-[190px]">
                                  <div className="flex items-center gap-1.5 text-[#1E2D4D] font-medium truncate max-w-[240px]">
                                    <Mail size={12} className="text-[#425D9A] shrink-0" />
                                    <span className="truncate">{u.email}</span>
                                  </div>
                                  {u.phoneNumber ? (
                                    <a
                                      href={waHref || '#'}
                                      target="_blank"
                                      rel="noreferrer"
                                      className="inline-flex items-center gap-1.5 text-emerald-700 hover:underline font-mono font-semibold"
                                    >
                                      <Phone size={12} className="shrink-0" />
                                      <span>{u.phoneNumber}</span>
                                    </a>
                                  ) : (
                                    <span className="text-[11px] text-[#5C6573]/70 italic">
                                      {isId ? 'No. HP belum diisi' : 'Phone not filled yet'}
                                    </span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-[11px] text-[#5C6573]/70">—</span>
                              )}
                            </td>

                            <td className="py-3 px-3 whitespace-nowrap">
                              {u ? (
                                <div className="space-y-0.5">
                                  <div className="font-semibold text-[#1E2D4D]">
                                    {u.searchCount > 0
                                      ? isId
                                        ? `Cari wajah ${u.searchCount}×`
                                        : `Searched ${u.searchCount}×`
                                      : isId
                                      ? 'Belum klik Cari Wajah'
                                      : 'Not searched yet'}
                                  </div>
                                  <div className="text-[10.5px] text-[#5C6573] flex items-center gap-1">
                                    <Clock size={10.5} />
                                    <span>
                                      {u.lastSearchedAt
                                        ? formatDateTime(u.lastSearchedAt, isId)
                                        : u.lastLoginAt
                                        ? `Login ${formatDateTime(u.lastLoginAt, isId)}`
                                        : formatDateTime(u.createdAt, isId)}
                                    </span>
                                  </div>
                                </div>
                              ) : (
                                <span className="text-[11px] text-[#5C6573]/70">
                                  {isId ? 'Menunggu scan' : 'Awaiting scan'}
                                </span>
                              )}
                            </td>

                            <td className="py-3 px-3">
                              <div className="flex items-center gap-2">
                                <div className="flex -space-x-2">
                                  {rec.appearances.slice(0, 3).map((app) => (
                                    <img
                                      key={app.mediaId}
                                      src={`${API_BASE}${app.thumbnailUrl}`}
                                      alt=""
                                      className="w-8 h-8 rounded-lg object-cover border-2 border-white shadow-2xs"
                                      loading="lazy"
                                    />
                                  ))}
                                </div>
                                <div>
                                  <div className="font-bold text-[#1E2D4D]">
                                    {rec.matchedPhotosCount} {isId ? 'foto/video' : 'items'}
                                  </div>
                                  <div className="text-[10.5px] text-[#5C6573]">
                                    {rec.bestSimilarity ? `${rec.bestSimilarity}% cocok` : `${rec.faceDetectionsCount} deteksi`}
                                  </div>
                                </div>
                              </div>
                            </td>

                            <td className="py-3 pl-3 pr-4 text-right whitespace-nowrap">
                              <div className="inline-flex items-center gap-1.5">
                                {!u && (
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setActionFeedback(null);
                                      setLanyardQuery('');
                                      setActiveRecord(rec);
                                    }}
                                    className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-[#84254F] hover:bg-[#6E1D41] text-white font-bold text-[11px] transition-colors cursor-pointer"
                                  >
                                    <Tag size={11.5} />
                                    <span>{isId ? 'Tandai Lanyard' : 'Tag Lanyard'}</span>
                                  </button>
                                )}
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setActionFeedback(null);
                                    setLanyardQuery('');
                                    setActiveRecord(rec);
                                  }}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FAF7F0] hover:bg-[#174C48] text-[#1E2D4D] hover:text-white font-bold text-[11px] transition-colors cursor-pointer"
                                >
                                  <Images size={12} />
                                  <span>{isId ? 'Detail' : 'Inspect'}</span>
                                </button>
                              </div>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </section>

            {/* Detail Drawer for Selected Face Index Cluster (Auto-Cropped Face + Manual Lanyard Tagging) */}
            {activeRecord && (() => {
              const uniqueCrops = Array.from(
                new Map(
                  activeRecord.appearances
                    .filter((a) => Boolean(a.faceCropUrl))
                    .map((a) => [a.faceId, a.faceCropUrl as string])
                ).entries()
              ).slice(0, 6);
              const mainCropUrl = activeRecord.faceCropUrl
                ? `${API_BASE}${activeRecord.faceCropUrl}`
                : uniqueCrops[0]
                ? `${API_BASE}${uniqueCrops[0][1]}`
                : null;

              return (
                <div
                  className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex justify-end"
                  onClick={() => setActiveRecord(null)}
                >
                  <aside
                    onClick={(e) => e.stopPropagation()}
                    className="w-full max-w-xl bg-white dark:bg-[#1E1F22] text-[#1E2D4D] dark:text-[#E3E3E3] h-full overflow-y-auto shadow-2xl flex flex-col"
                  >
                    <div className="sticky top-0 z-10 bg-white/95 dark:bg-[#1E1F22]/95 backdrop-blur-md border-b border-[#2B2B2B]/10 dark:border-white/10 p-4 sm:p-5 flex items-center justify-between gap-3">
                      <div className="flex items-center gap-3 min-w-0">
                        {mainCropUrl && (
                          <img
                            src={mainCropUrl}
                            alt={activeRecord.label}
                            className="w-12 h-12 rounded-2xl object-cover border-2 border-[#84254F]/35 shrink-0 bg-[#131314]"
                          />
                        )}
                        <div className="min-w-0">
                          <h2 className="font-display text-lg font-extrabold text-[#1E2D4D] dark:text-[#E3E3E3] truncate">
                            {activeRecord.user?.name || activeRecord.label}
                          </h2>
                          <p className="text-xs text-[#5C6573] dark:text-[#9AA0A6]">
                            {activeRecord.matchedPhotosCount} {isId ? 'foto/video terekam' : 'recorded items'} · {activeRecord.faceDetectionsCount} {isId ? 'deteksi wajah' : 'face detections'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => setActiveRecord(null)}
                        className="w-9 h-9 rounded-full hover:bg-[#FAF7F0] dark:hover:bg-white/10 flex items-center justify-center text-[#5C6573] dark:text-[#9AA0A6] cursor-pointer shrink-0"
                      >
                        <X size={18} />
                      </button>
                    </div>

                    <div className="p-4 sm:p-5 space-y-5 flex-1">
                      {/* Auto-Cropped Face Gallery (So Admin clearly sees WHICH person in the group photo this cluster is!) */}
                      {mainCropUrl && (
                        <div className="rounded-2xl bg-[#FAF7F0] dark:bg-[#282A2E] border border-[#2B2B2B]/10 dark:border-white/10 p-3.5 space-y-2.5">
                          <div className="flex items-center justify-between text-[11px] font-bold uppercase tracking-wider text-[#84254F] dark:text-[#F48FB1]">
                            <span className="inline-flex items-center gap-1.5">
                              <ScanFace size={13} />
                              <span>{isId ? 'Auto-Crop Wajah yang Dimaksud' : 'Auto-Cropped Target Face'}</span>
                            </span>
                            <span className="font-mono text-[10px] text-[#5C6573] dark:text-[#9AA0A6]">
                              {activeRecord.faceIds?.length || 0} {isId ? 'indeks' : 'faces'}
                            </span>
                          </div>
                          <div className="flex items-center gap-2.5 overflow-x-auto pb-1">
                            <img
                              src={mainCropUrl}
                              alt="Crop utama"
                              className="w-20 h-20 rounded-2xl object-cover border-2 border-[#84254F] shadow-sm shrink-0 bg-[#131314]"
                            />
                            {uniqueCrops
                              .filter(([fid]) => fid !== activeRecord.representativeFaceId)
                              .slice(0, 4)
                              .map(([fid, url]) => (
                                <img
                                  key={fid}
                                  src={`${API_BASE}${url}`}
                                  alt={`Crop #${fid}`}
                                  className="w-16 h-16 rounded-xl object-cover border border-[#2B2B2B]/15 dark:border-white/15 shrink-0 bg-[#131314]"
                                  loading="lazy"
                                />
                              ))}
                          </div>
                        </div>
                      )}

                      {/* User Identity & Contact Card */}
                      {activeRecord.user ? (
                        <div className="rounded-2xl bg-[#FAF7F0] dark:bg-[#282A2E] border border-[#2B2B2B]/10 dark:border-white/10 p-4 space-y-3 text-xs">
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-3 min-w-0">
                              {activeRecord.user.avatarUrl && (
                                <img
                                  src={
                                    activeRecord.user.avatarUrl.startsWith('http')
                                      ? activeRecord.user.avatarUrl
                                      : `${API_BASE}${activeRecord.user.avatarUrl}`
                                  }
                                  alt={activeRecord.user.name}
                                  className="w-14 h-14 rounded-2xl object-cover border border-[#2B2B2B]/10 dark:border-white/15 shrink-0"
                                />
                              )}
                              <div className="min-w-0">
                                <div className="text-sm font-extrabold text-[#1E2D4D] dark:text-[#E3E3E3] truncate">{activeRecord.user.name}</div>
                                <div className="text-[#5C6573] dark:text-[#9AA0A6] truncate">{activeRecord.user.email}</div>
                                <div className="mt-1 flex flex-wrap gap-1.5">
                                  <span className="px-2 py-0.5 rounded-md bg-white dark:bg-[#1E1F22] border border-[#2B2B2B]/10 dark:border-white/15 font-bold text-[10.5px] text-[#174C48] dark:text-[#8BEBD3]">
                                    {activeRecord.user.authSource}
                                  </span>
                                  <span className="px-2 py-0.5 rounded-md bg-white dark:bg-[#1E1F22] border border-[#2B2B2B]/10 dark:border-white/15 font-bold text-[10.5px] text-[#425D9A] dark:text-[#8AB4F8]">
                                    {activeRecord.user.role}
                                  </span>
                                  {activeRecord.user.lanyardStatus && (
                                    <span className="px-2 py-0.5 rounded-md bg-emerald-50 dark:bg-emerald-500/15 border border-emerald-200 dark:border-emerald-500/30 font-bold text-[10.5px] text-emerald-700 dark:text-emerald-300">
                                      Lanyard: {activeRecord.user.lanyardStatus}
                                    </span>
                                  )}
                                </div>
                              </div>
                            </div>

                            {activeRecord.manuallyAssigned && activeRecord.assignedFaceIds?.length > 0 && (
                              <button
                                type="button"
                                disabled={unassigning}
                                onClick={() => void handleUnassignManual(activeRecord)}
                                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-red-50 hover:bg-red-100 dark:bg-red-500/15 dark:hover:bg-red-500/25 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300 font-bold text-[11px] shrink-0 cursor-pointer disabled:opacity-50"
                              >
                                {unassigning ? <Loader2 size={12} className="animate-spin" /> : <Unlink size={12} />}
                                <span>{isId ? 'Lepas Tautan' : 'Unlink'}</span>
                              </button>
                            )}
                          </div>

                          <dl className="grid grid-cols-2 gap-3 pt-2 border-t border-[#2B2B2B]/10 dark:border-white/10">
                            <div>
                              <dt className="text-[10.5px] uppercase font-bold text-[#5C6573] dark:text-[#9AA0A6]">No. HP / WhatsApp</dt>
                              <dd className="mt-0.5 font-mono font-bold text-[#1E2D4D] dark:text-[#E3E3E3]">
                                {activeRecord.user.phoneNumber ? (
                                  <a
                                    href={buildWhatsAppHref(activeRecord.user.phoneNumber) || '#'}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-emerald-700 dark:text-emerald-400 hover:underline"
                                  >
                                    {activeRecord.user.phoneNumber}
                                  </a>
                                ) : (
                                  '—'
                                )}
                              </dd>
                            </div>
                            <div>
                              <dt className="text-[10.5px] uppercase font-bold text-[#5C6573] dark:text-[#9AA0A6]">Gender</dt>
                              <dd className="mt-0.5 font-semibold text-[#1E2D4D] dark:text-[#E3E3E3]">{activeRecord.user.gender || '—'}</dd>
                            </div>
                            {activeRecord.user.nim && (
                              <div>
                                <dt className="text-[10.5px] uppercase font-bold text-[#5C6573] dark:text-[#9AA0A6]">NIM / Divisi</dt>
                                <dd className="mt-0.5 font-semibold text-[#1E2D4D] dark:text-[#E3E3E3]">
                                  {activeRecord.user.nim} {activeRecord.user.division ? `· ${activeRecord.user.division}` : ''}
                                </dd>
                              </div>
                            )}
                            <div>
                              <dt className="text-[10.5px] uppercase font-bold text-[#5C6573] dark:text-[#9AA0A6]">Aktivitas Pencarian</dt>
                              <dd className="mt-0.5 font-semibold text-[#1E2D4D] dark:text-[#E3E3E3]">
                                {activeRecord.user.searchCount}× ({formatDateTime(activeRecord.user.lastSearchedAt, isId)})
                              </dd>
                            </div>
                          </dl>
                        </div>
                      ) : null}

                      {/* Manual Admin Lanyard Participant Tagging Picker */}
                      {activeRecord.faceIds && activeRecord.faceIds.length > 0 && (
                        <div className="rounded-2xl bg-white dark:bg-[#282A2E] border-2 border-[#84254F]/25 dark:border-[#F48FB1]/30 p-4 space-y-3 text-xs shadow-sm">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <h3 className="font-bold text-sm text-[#1E2D4D] dark:text-[#E3E3E3] flex items-center gap-1.5">
                                <IdCard size={15} className="text-[#84254F] dark:text-[#F48FB1]" />
                                <span>
                                  {activeRecord.user
                                    ? isId
                                      ? 'Ubah / Tautkan Manual ke Data Lanyard'
                                      : 'Reassign Manually to Lanyard Data'
                                    : isId
                                    ? 'Tandai Manual ke Data Peserta Lanyard'
                                    : 'Tag Manually to Lanyard Participant'}
                                </span>
                              </h3>
                              <p className="text-[11px] text-[#5C6573] dark:text-[#9AA0A6] mt-0.5">
                                {isId
                                  ? `Pilih pemilik wajah di atas dari ${data?.lanyardParticipants?.length || 0} peserta Lanyard PowerPlay 3.0.`
                                  : `Pick the owner of this face from ${data?.lanyardParticipants?.length || 0} Lanyard participants.`}
                              </p>
                            </div>
                          </div>

                          <div className="relative">
                            <Search size={13.5} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#5C6573] dark:text-[#9AA0A6]" />
                            <input
                              type="text"
                              value={lanyardQuery}
                              onChange={(e) => setLanyardQuery(e.target.value)}
                              placeholder={
                                isId
                                  ? 'Ketik nama, NIM, panggilan, atau divisi peserta Lanyard…'
                                  : 'Search Lanyard name, NIM, alias, or division…'
                              }
                              className="w-full pl-8 pr-3 py-2 rounded-xl bg-[#FAF7F0] dark:bg-[#1E1F22] border border-[#2B2B2B]/15 dark:border-white/15 text-xs font-medium text-[#1E2D4D] dark:text-[#E3E3E3] focus:outline-none focus:border-[#84254F] dark:focus:border-[#F48FB1]"
                            />
                          </div>

                          <label className="flex items-center gap-2 text-[11px] text-[#5C6573] dark:text-[#9AA0A6] cursor-pointer select-none">
                            <input
                              type="checkbox"
                              checked={syncEmbeddingOnAssign}
                              onChange={(e) => setSyncEmbeddingOnAssign(e.target.checked)}
                              className="rounded accent-[#84254F]"
                            />
                            <span>
                              {isId
                                ? 'Simpan vektor wajah ke data Lanyard agar foto lain orang ini ikut otomatis cocok'
                                : 'Save face embedding to Lanyard record so other photos auto-match too'}
                            </span>
                          </label>

                          <div className="max-h-60 overflow-y-auto divide-y divide-[#2B2B2B]/10 dark:divide-white/10 rounded-xl border border-[#2B2B2B]/10 dark:border-white/10 bg-[#FAF7F0]/60 dark:bg-[#1E1F22]">
                            {filteredLanyardParticipants.length === 0 ? (
                              <div className="p-4 text-center text-[11px] text-[#5C6573] dark:text-[#9AA0A6]">
                                {isId ? 'Peserta Lanyard tidak ditemukan.' : 'No Lanyard participants found.'}
                              </div>
                            ) : (
                              filteredLanyardParticipants.map((p) => {
                                const isCurrent = activeRecord.participantId === p.id;
                                const isBusy = assigningParticipantId === p.id;
                                return (
                                  <div
                                    key={p.id}
                                    className="px-3 py-2 flex items-center justify-between gap-2.5 hover:bg-white dark:hover:bg-[#282A2E] transition-colors"
                                  >
                                    <div className="flex items-center gap-2.5 min-w-0">
                                      <div className="w-10 h-10 rounded-xl overflow-hidden bg-[#ECE6D9] dark:bg-[#282A2E] border border-[#2B2B2B]/10 dark:border-white/15 shrink-0 flex items-center justify-center">
                                        {p.photoUrl ? (
                                          <img
                                            src={p.photoUrl.startsWith('http') ? p.photoUrl : `${API_BASE}${p.photoUrl}`}
                                            alt={p.name}
                                            className="w-full h-full object-cover"
                                            loading="lazy"
                                          />
                                        ) : (
                                          <span className="text-[11px] font-bold text-[#5C6573]">
                                            {p.name.slice(0, 2).toUpperCase()}
                                          </span>
                                        )}
                                      </div>
                                      <div className="min-w-0">
                                        <div className="font-bold text-[#1E2D4D] dark:text-[#E3E3E3] truncate">
                                          {p.name}
                                          {p.alias ? (
                                            <span className="font-normal text-[#5C6573] dark:text-[#9AA0A6]"> ({p.alias})</span>
                                          ) : null}
                                        </div>
                                        <div className="text-[10.5px] text-[#5C6573] dark:text-[#9AA0A6] truncate">
                                          <span className="font-mono font-semibold text-[#174C48] dark:text-[#8BEBD3]">{p.nim}</span>
                                          {p.division ? ` · ${p.division}` : ''}
                                          {p.lanyardStatus ? ` · ${p.lanyardStatus}` : ''}
                                        </div>
                                      </div>
                                    </div>
                                    <button
                                      type="button"
                                      disabled={isBusy || isCurrent || assigningParticipantId !== null}
                                      onClick={() => void handleAssignToLanyard(activeRecord, p)}
                                      className={`inline-flex items-center gap-1 px-3 py-1.5 rounded-lg text-[11px] font-bold shrink-0 transition-colors cursor-pointer disabled:opacity-50 ${
                                        isCurrent
                                          ? 'bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300'
                                          : 'bg-[#174C48] hover:bg-[#113936] text-white'
                                      }`}
                                    >
                                      {isBusy ? (
                                        <Loader2 size={12} className="animate-spin" />
                                      ) : isCurrent ? (
                                        <Check size={12} />
                                      ) : (
                                        <Tag size={11.5} />
                                      )}
                                      <span>{isCurrent ? (isId ? 'Terpilih' : 'Linked') : isId ? 'Tandai' : 'Assign'}</span>
                                    </button>
                                  </div>
                                );
                              })
                            )}
                          </div>
                        </div>
                      )}

                      {/* Recorded Appearances Grid */}
                      <div className="space-y-2.5">
                        <h3 className="text-xs font-bold uppercase tracking-wider text-[#5C6573] dark:text-[#9AA0A6]">
                          {isId ? `Kemunculan di Dokumentasi (${activeRecord.appearances.length})` : `Appearances (${activeRecord.appearances.length})`}
                        </h3>
                        {activeRecord.appearances.length === 0 ? (
                          <p className="text-xs text-[#5C6573] dark:text-[#9AA0A6] italic">
                            {isId ? 'Belum ada foto event yang cocok pada ambang akurasi ini.' : 'No matched event photos at this threshold.'}
                          </p>
                        ) : (
                          <div className="grid grid-cols-2 sm:grid-cols-3 gap-2.5">
                            {activeRecord.appearances.map((app) => {
                              const href = app.eventSlug ? `/events/${encodeURIComponent(app.eventSlug)}?file=${app.mediaId}` : '#';
                              return (
                                <Link
                                  key={`${app.mediaId}-${app.faceId}`}
                                  href={href}
                                  target="_blank"
                                  className="group block rounded-xl overflow-hidden border border-[#2B2B2B]/10 dark:border-white/10 bg-[#F4F3EF] dark:bg-[#282A2E] hover:border-[#174C48] dark:hover:border-[#8BEBD3] transition-colors"
                                >
                                  <div className="relative aspect-[4/3] overflow-hidden bg-white dark:bg-[#131314]">
                                    <img
                                      src={`${API_BASE}${app.thumbnailUrl}`}
                                      alt={app.originalName || `Media #${app.mediaId}`}
                                      className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                                      loading="lazy"
                                    />
                                    {app.faceCropUrl && (
                                      <img
                                        src={`${API_BASE}${app.faceCropUrl}`}
                                        alt="Crop"
                                        className="w-9 h-9 rounded-lg object-cover border-2 border-white shadow-md absolute bottom-1 right-1 bg-[#131314]"
                                        loading="lazy"
                                      />
                                    )}
                                    {app.similarity !== null && (
                                      <span className="absolute bottom-1 left-1 px-1.5 py-0.5 rounded bg-black/65 text-white text-[9.5px] font-mono font-bold">
                                        {app.manuallyAssigned ? 'Manual' : `${app.similarity}%`}
                                      </span>
                                    )}
                                    <span className="absolute top-1 right-1 w-6 h-6 rounded-full bg-black/55 text-white flex items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity">
                                      <ExternalLink size={11} />
                                    </span>
                                  </div>
                                  <div className="px-2 py-1.5 text-[10.5px] font-semibold text-[#1E2D4D] dark:text-[#E3E3E3] truncate">
                                    {(app.originalName || `#${app.mediaId}`).split('/').pop()}
                                  </div>
                                </Link>
                              );
                            })}
                          </div>
                        )}
                      </div>
                    </div>
                  </aside>
                </div>
              );
            })()}
          </div>
        );
      }}
    </AdminPortalShell>
  );
}
