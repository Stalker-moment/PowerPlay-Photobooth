'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import {
  BarChart3,
  Eye,
  Users,
  Globe,
  Download,
  ZoomIn,
  Play,
  Heart,
  Share2,
  Search,
  ExternalLink,
  Smartphone,
  Monitor,
  Tablet,
  Clock,
  X,
  AlertCircle,
  Sparkles,
  Images,
  Activity,
  FolderOpen,
  Info,
  Link2,
  UserCheck,
  Archive,
  CheckCircle2,
  Camera,
  QrCode,
  Wand2,
} from 'lucide-react';
import AdminPortalShell from '../../../components/admin/AdminPortalShell';
import {
  API_BASE,
  getAdminGalleryAnalyticsReport,
  AdminGalleryAnalyticsReport,
  AdminGalleryAccountViewer,
  AdminGalleryGuestIpViewer,
  AdminGalleryTopMediaItem,
  AdminGalleryBoothSessionItem,
} from '../../../lib/api';

const ACTION_META: Record<string, { labelId: string; labelEn: string; color: string }> = {
  GALLERY_VIEW: { labelId: 'Buka Galeri', labelEn: 'Gallery View', color: 'bg-sky-50 text-sky-800 border-sky-200 dark:bg-sky-500/15 dark:text-sky-300 dark:border-sky-500/30' },
  MEDIA_VIEW: { labelId: 'Lihat Foto/Video', labelEn: 'Media View', color: 'bg-blue-50 text-blue-800 border-blue-200 dark:bg-blue-500/15 dark:text-blue-300 dark:border-blue-500/30' },
  MEDIA_DOWNLOAD: { labelId: 'Unduh HD', labelEn: 'HD Download', color: 'bg-emerald-50 text-emerald-800 border-emerald-200 dark:bg-emerald-500/15 dark:text-emerald-300 dark:border-emerald-500/30' },
  MEDIA_ZIP_DOWNLOAD: { labelId: 'Unduh ZIP Massal', labelEn: 'Bulk ZIP', color: 'bg-teal-50 text-teal-800 border-teal-200 dark:bg-teal-500/15 dark:text-teal-300 dark:border-teal-500/30' },
  MEDIA_ZOOM: { labelId: 'Zoom Foto', labelEn: 'Photo Zoom', color: 'bg-violet-50 text-violet-800 border-violet-200 dark:bg-violet-500/15 dark:text-violet-300 dark:border-violet-500/30' },
  MEDIA_VIDEO_PLAY: { labelId: 'Putar Video', labelEn: 'Video Play', color: 'bg-amber-50 text-amber-800 border-amber-200 dark:bg-amber-500/15 dark:text-amber-300 dark:border-amber-500/30' },
  MEDIA_FAVORITE: { labelId: 'Favorit', labelEn: 'Favorite', color: 'bg-rose-50 text-rose-800 border-rose-200 dark:bg-rose-500/15 dark:text-rose-300 dark:border-rose-500/30' },
  MEDIA_COPY_LINK: { labelId: 'Salin Link / Kode', labelEn: 'Copy Link / Code', color: 'bg-indigo-50 text-indigo-800 border-indigo-200 dark:bg-indigo-500/15 dark:text-indigo-300 dark:border-indigo-500/30' },
  MEDIA_SHARE: { labelId: 'Bagikan', labelEn: 'Share', color: 'bg-fuchsia-50 text-fuchsia-800 border-fuchsia-200 dark:bg-fuchsia-500/15 dark:text-fuchsia-300 dark:border-fuchsia-500/30' },
  MEDIA_OPEN_DRIVE: { labelId: 'Buka Google Drive', labelEn: 'Open Drive', color: 'bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30' },
  MEDIA_INFO_OPEN: { labelId: 'Detail Info File', labelEn: 'File Info', color: 'bg-slate-100 text-slate-700 border-slate-200 dark:bg-white/10 dark:text-slate-300 dark:border-white/15' },
  FOLDER_OPEN: { labelId: 'Buka Folder', labelEn: 'Open Folder', color: 'bg-orange-50 text-orange-800 border-orange-200 dark:bg-orange-500/15 dark:text-orange-300 dark:border-orange-500/30' },
  SEARCH_QUERY: { labelId: 'Pencarian Drive / Booth', labelEn: 'Search Query', color: 'bg-yellow-50 text-yellow-800 border-yellow-200 dark:bg-yellow-500/15 dark:text-yellow-300 dark:border-yellow-500/30' },
  FACE_SEARCH: { labelId: 'Cari Wajah AI', labelEn: 'AI Face Search', color: 'bg-pink-50 text-pink-800 border-pink-200 dark:bg-pink-500/15 dark:text-pink-300 dark:border-pink-500/30' },
  BOOTH_CLAIM_UNLOCK: { labelId: 'Buka Struk QR', labelEn: 'QR Claim Unlock', color: 'bg-red-50 text-red-800 border-red-200 dark:bg-red-500/15 dark:text-red-300 dark:border-red-500/30' },
  BOOTH_STUDIO_EDIT: { labelId: 'Edit Studio Booth', labelEn: 'Booth Studio Edit', color: 'bg-purple-50 text-purple-800 border-purple-200 dark:bg-purple-500/15 dark:text-purple-300 dark:border-purple-500/30' },
  MEDIA_EMAIL_SEND: { labelId: 'Kirim Email Booth', labelEn: 'Booth Email Send', color: 'bg-cyan-50 text-cyan-800 border-cyan-200 dark:bg-cyan-500/15 dark:text-cyan-300 dark:border-cyan-500/30' },
};

function formatActionLabel(action: string, isId: boolean): string {
  const m = ACTION_META[action];
  return m ? (isId ? m.labelId : m.labelEn) : action;
}

function formatDateTime(iso: string | null | undefined, isId: boolean): string {
  if (!iso) return '—';
  try {
    return new Date(iso).toLocaleString(isId ? 'id-ID' : 'en-GB', {
      day: '2-digit',
      month: 'short',
      hour: '2-digit',
      minute: '2-digit',
      second: '2-digit',
    });
  } catch {
    return iso;
  }
}

function csvCell(val: unknown): string {
  const s = String(val ?? '').replace(/\r?\n/g, ' ');
  return `"${s.replace(/"/g, '""')}"`;
}

function formatMetadataSummary(meta: Record<string, any> | null | undefined): string {
  if (!meta || typeof meta !== 'object') return '—';
  const parts: string[] = [];
  if (meta.shortCode) parts.push(`#${meta.shortCode}`);
  if (meta.channel === 'qr_claim') parts.push('Klaim QR');
  else if (meta.channel === 'photobooth' || meta.channel === 'photobooth_tab' || meta.channel === 'public_photobooth_tab') parts.push('Tab Photobooth');
  if (meta.studioTab) parts.push(`Tab: ${meta.studioTab}`);
  if (meta.tool && meta.value) parts.push(`${meta.tool}: ${meta.value}`);
  if (meta.assetKind) parts.push(String(meta.assetKind));
  if (meta.shareType) parts.push(String(meta.shareType));
  if (meta.zoomPercent) parts.push(`Zoom ${meta.zoomPercent}%`);
  if (meta.folderPath) parts.push(`Folder: ${meta.folderPath}`);
  if (meta.query) parts.push(`Cari: "${meta.query}"`);
  if (typeof meta.count === 'number' && meta.count > 1) parts.push(`${meta.count} item`);
  if (typeof meta.favorited === 'boolean') parts.push(meta.favorited ? 'Ditambahkan' : 'Dihapus');
  if (meta.source && meta.source !== meta.channel) parts.push(String(meta.source));
  if (meta.trigger) parts.push(String(meta.trigger));
  return parts.length > 0 ? parts.join(' · ') : '—';
}

export default function PortalGalleryAnalyticsPage() {
  const [data, setData] = useState<AdminGalleryAnalyticsReport | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [eventSlug, setEventSlug] = useState<string>('');
  const [scope, setScope] = useState<'all' | 'gallery' | 'photobooth'>('all');
  const [range, setRange] = useState<'24h' | '7d' | '30d' | 'all'>('30d');
  const [activeTab, setActiveTab] = useState<'viewers' | 'booth' | 'media' | 'breakdown' | 'logs'>('viewers');
  const [viewerSubTab, setViewerSubTab] = useState<'accounts' | 'guests'>('accounts');
  const [logActionFilter, setLogActionFilter] = useState<string>('');
  const [search, setSearch] = useState('');

  const [selectedAccount, setSelectedAccount] = useState<AdminGalleryAccountViewer | null>(null);
  const [selectedGuestIp, setSelectedGuestIp] = useState<AdminGalleryGuestIpViewer | null>(null);
  const [selectedTopMedia, setSelectedTopMedia] = useState<AdminGalleryTopMediaItem | null>(null);
  const [selectedBoothSession, setSelectedBoothSession] = useState<AdminGalleryBoothSessionItem | null>(null);

  const loadReport = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const res = await getAdminGalleryAnalyticsReport({
        eventSlug: eventSlug || undefined,
        range,
        scope,
      });
      setData(res);
    } catch (err: any) {
      setError(err?.message || 'Gagal memuat laporan analitik galeri.');
    } finally {
      setLoading(false);
    }
  }, [eventSlug, range, scope]);

  useEffect(() => {
    void loadReport();
  }, [loadReport]);

  const q = search.trim().toLowerCase();

  const filteredAccounts = useMemo(() => {
    const list = data?.accountViewers || [];
    if (!q) return list;
    return list.filter(
      (a) =>
        a.name.toLowerCase().includes(q) ||
        a.email.toLowerCase().includes(q) ||
        (a.nim || '').toLowerCase().includes(q) ||
        (a.division || '').toLowerCase().includes(q) ||
        a.ipAddresses.some((ip) => ip.toLowerCase().includes(q))
    );
  }, [data?.accountViewers, q]);

  const filteredGuestIps = useMemo(() => {
    const list = data?.guestIpViewers || [];
    if (!q) return list;
    return list.filter(
      (g) =>
        g.ipAddress.toLowerCase().includes(q) ||
        g.deviceSummary.toLowerCase().includes(q)
    );
  }, [data?.guestIpViewers, q]);

  const filteredMedia = useMemo(() => {
    const list = data?.topMedia || [];
    if (!q) return list;
    return list.filter(
      (m) =>
        (m.originalName || `#${m.mediaId}`).toLowerCase().includes(q) ||
        m.viewers.some((v) => v.name.toLowerCase().includes(q) || v.ipAddress.toLowerCase().includes(q))
    );
  }, [data?.topMedia, q]);

  const filteredBoothSessions = useMemo(() => {
    const list = data?.boothSessions || [];
    if (!q) return list;
    return list.filter(
      (b) =>
        b.shortCode.toLowerCase().includes(q) ||
        b.sessionKey.toLowerCase().includes(q) ||
        b.style.toLowerCase().includes(q) ||
        (b.eventTitle || '').toLowerCase().includes(q) ||
        b.viewers.some((v) => v.name.toLowerCase().includes(q) || v.ipAddress.toLowerCase().includes(q))
    );
  }, [data?.boothSessions, q]);

  const filteredLogs = useMemo(() => {
    const list = data?.recentLogs || [];
    return list.filter((l) => {
      if (logActionFilter && l.action !== logActionFilter) return false;
      if (!q) return true;
      return (
        l.ipAddress.toLowerCase().includes(q) ||
        (l.user?.name || '').toLowerCase().includes(q) ||
        (l.user?.email || '').toLowerCase().includes(q) ||
        (l.media?.originalName || '').toLowerCase().includes(q) ||
        String(l.metadata?.shortCode || '').toLowerCase().includes(q) ||
        String(l.metadata?.sessionKey || '').toLowerCase().includes(q) ||
        l.action.toLowerCase().includes(q)
      );
    });
  }, [data?.recentLogs, logActionFilter, q]);

  const handleExportCsv = (isId: boolean) => {
    if (!data?.recentLogs?.length) return;
    const headers = [
      'Waktu',
      'Aksi',
      'Nama Akun',
      'Email',
      'NIM',
      'Divisi',
      'IP Address',
      'Flushed dari Guest',
      'File / Media',
      'Acara',
      'Perangkat',
      'Browser',
      'OS',
      'Metadata',
    ];
    const rows = filteredLogs.map((l) =>
      [
        formatDateTime(l.occurredAt, isId),
        formatActionLabel(l.action, isId),
        l.user?.name || 'Tamu (Guest)',
        l.user?.email || '',
        l.user?.nim || '',
        l.user?.division || '',
        l.ipAddress,
        l.flushedFromGuest ? 'YA' : 'TIDAK',
        l.media?.originalName || (l.media ? `#${l.media.id}` : ''),
        l.event?.title || '',
        l.deviceType || '',
        l.browser || '',
        l.os || '',
        formatMetadataSummary(l.metadata),
      ]
        .map(csvCell)
        .join(',')
    );
    const csvContent = `\uFEFF${[headers.map(csvCell).join(','), ...rows].join('\r\n')}`;
    const blob = new Blob([csvContent], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `analitik-galeri-${eventSlug || 'semua'}-${range}-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
  };

  return (
    <AdminPortalShell
      titleId="Analitik Galeri & Aktivitas Pengunjung"
      titleEn="Gallery Analytics & Viewer Insights"
      subtitleId="Pantau total view galeri & tiap foto/video berdasarkan IP address dan akun login, termasuk riwayat tamu yang otomatis di-flush saat login serta interaksi detail (Unduh, Zoom, Putar Video, Bagikan, Favorit)."
      subtitleEn="Track gallery & per-media views by IP address and signed-in accounts, including guest localStorage history flushed upon login plus granular interactions."
      onRefresh={loadReport}
      refreshing={loading}
    >
      {({ isId }) => {
        const s = data?.summary;
        const maxActionCount = Math.max(1, ...(data?.actionBreakdown?.map((a) => a.count) || [1]));
        const maxDailyInteractions = Math.max(1, ...(data?.dailyTrends?.map((d) => d.totalInteractions) || [1]));
        const totalDevices = Math.max(
          1,
          (data?.deviceBreakdown?.MOBILE || 0) +
            (data?.deviceBreakdown?.DESKTOP || 0) +
            (data?.deviceBreakdown?.TABLET || 0) +
            (data?.deviceBreakdown?.OTHER || 0)
        );

        return (
          <div className="space-y-5">
            {error && (
              <div role="alert" className="p-3.5 rounded-xl bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/30 text-red-800 dark:text-red-300 text-xs font-semibold flex items-center gap-2">
                <AlertCircle size={15} className="shrink-0" />
                <span>{error}</span>
              </div>
            )}

            {/* KPI Cards Grid */}
            <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-6 gap-3">
              <div className="bg-white dark:bg-[#1E1F22] rounded-2xl border border-[#2B2B2B]/10 dark:border-white/10 p-4 shadow-sm">
                <div className="flex items-center justify-between text-[10.5px] font-bold uppercase tracking-wider text-[#5C6573] dark:text-[#9AA0A6]">
                  <span>{isId ? 'Total View' : 'Total Views'}</span>
                  <Eye size={14} className="text-[#174C48] dark:text-[#8BEBD3]" />
                </div>
                <p className="font-display text-2xl font-extrabold text-[#1E2D4D] dark:text-[#E3E3E3] mt-1">
                  {s?.totalCombinedViews ?? '—'}
                </p>
                <p className="text-[10.5px] text-[#5C6573] dark:text-[#9AA0A6] mt-0.5">
                  {s ? `${s.totalGalleryViews} galeri · ${s.totalMediaViews} file` : '…'}
                </p>
              </div>

              <div className="bg-white dark:bg-[#1E1F22] rounded-2xl border border-emerald-200 dark:border-emerald-500/30 p-4 shadow-sm">
                <div className="flex items-center justify-between text-[10.5px] font-bold uppercase tracking-wider text-emerald-800 dark:text-emerald-300">
                  <span>{isId ? 'Akun Login' : 'Accounts'}</span>
                  <UserCheck size={14} className="text-emerald-600 dark:text-emerald-400" />
                </div>
                <p className="font-display text-2xl font-extrabold text-emerald-700 dark:text-emerald-400 mt-1">
                  {s?.uniqueAccountsCount ?? '—'}
                </p>
                <p className="text-[10.5px] text-[#5C6573] dark:text-[#9AA0A6] mt-0.5">
                  {s ? `${s.flushedFromGuestCount} aksi di-flush` : '…'}
                </p>
              </div>

              <div className="bg-white dark:bg-[#1E1F22] rounded-2xl border border-[#425D9A]/25 dark:border-[#8AB4F8]/30 p-4 shadow-sm">
                <div className="flex items-center justify-between text-[10.5px] font-bold uppercase tracking-wider text-[#425D9A] dark:text-[#8AB4F8]">
                  <span>{isId ? 'IP Unik' : 'Unique IPs'}</span>
                  <Globe size={14} className="text-[#425D9A] dark:text-[#8AB4F8]" />
                </div>
                <p className="font-display text-2xl font-extrabold text-[#1E2D4D] dark:text-[#E3E3E3] mt-1">
                  {s?.uniqueIpsCount ?? '—'}
                </p>
                <p className="text-[10.5px] text-[#5C6573] dark:text-[#9AA0A6] mt-0.5">
                  {s ? `${s.guestOnlyIpsCount} IP tamu belum login` : '…'}
                </p>
              </div>

              <div className="bg-white dark:bg-[#1E1F22] rounded-2xl border border-[#2B2B2B]/10 dark:border-white/10 p-4 shadow-sm">
                <div className="flex items-center justify-between text-[10.5px] font-bold uppercase tracking-wider text-[#5C6573] dark:text-[#9AA0A6]">
                  <span>{isId ? 'Unduhan' : 'Downloads'}</span>
                  <Download size={14} className="text-emerald-600 dark:text-emerald-400" />
                </div>
                <p className="font-display text-2xl font-extrabold text-[#1E2D4D] dark:text-[#E3E3E3] mt-1">
                  {s?.totalDownloads ?? '—'}
                </p>
                <p className="text-[10.5px] text-[#5C6573] dark:text-[#9AA0A6] mt-0.5">
                  {isId ? 'HD tunggal + ZIP' : 'Single HD + ZIP'}
                </p>
              </div>

              <div className="bg-white dark:bg-[#1E1F22] rounded-2xl border border-[#2B2B2B]/10 dark:border-white/10 p-4 shadow-sm">
                <div className="flex items-center justify-between text-[10.5px] font-bold uppercase tracking-wider text-[#5C6573] dark:text-[#9AA0A6]">
                  <span>{isId ? 'Zoom, Video & Studio' : 'Zoom, Play & Studio'}</span>
                  <ZoomIn size={14} className="text-violet-600 dark:text-violet-400" />
                </div>
                <p className="font-display text-2xl font-extrabold text-[#1E2D4D] dark:text-[#E3E3E3] mt-1">
                  {s ? s.totalZooms + s.totalVideoPlays + (s.totalBoothStudioEdits || 0) : '—'}
                </p>
                <p className="text-[10.5px] text-[#5C6573] dark:text-[#9AA0A6] mt-0.5">
                  {s ? `${s.totalZooms} zoom · ${s.totalVideoPlays} video · ${s.totalBoothStudioEdits || 0} studio` : '…'}
                </p>
              </div>

              <div className="bg-white dark:bg-[#1E1F22] rounded-2xl border border-[#2B2B2B]/10 dark:border-white/10 p-4 shadow-sm">
                <div className="flex items-center justify-between text-[10.5px] font-bold uppercase tracking-wider text-[#5C6573] dark:text-[#9AA0A6]">
                  <span>{isId ? 'Total Interaksi' : 'Total Activity'}</span>
                  <Activity size={14} className="text-[#84254F] dark:text-[#F48FB1]" />
                </div>
                <p className="font-display text-2xl font-extrabold text-[#84254F] dark:text-[#F48FB1] mt-1">
                  {s?.totalEvents ?? '—'}
                </p>
                <p className="text-[10.5px] text-[#5C6573] dark:text-[#9AA0A6] mt-0.5">
                  {s ? `${s.totalSharesAndLinks} share · ${s.totalBoothUnlocks || 0} QR · ${s.totalFavorites} fav` : '…'}
                </p>
              </div>
            </div>

            {/* Filter & Tab Container */}
            <section className="bg-white dark:bg-[#1E1F22] rounded-2xl border border-[#2B2B2B]/10 dark:border-white/10 shadow-sm overflow-hidden">
              <div className="p-4 sm:p-5 border-b border-[#2B2B2B]/10 dark:border-white/10 space-y-3">
                {/* Source Scope Filter Bar */}
                <div className="flex flex-wrap items-center justify-between gap-2 pb-2.5 border-b border-[#2B2B2B]/8 dark:border-white/8">
                  <div className="flex flex-wrap items-center gap-1.5">
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#5C6573] dark:text-[#9AA0A6] mr-1">
                      {isId ? 'Sumber Data:' : 'Source Scope:'}
                    </span>
                    {(
                      [
                        ['all', isId ? 'Semua Sumber' : 'All Sources', Sparkles],
                        ['gallery', isId ? 'Galeri Foto' : 'Photo Gallery', Images],
                        ['photobooth', isId ? 'Photobooth (Publik & QR)' : 'Photobooth (Tab & QR)', Camera],
                      ] as const
                    ).map(([scVal, scLbl, ScIcon]) => (
                      <button
                        key={scVal}
                        type="button"
                        onClick={() => {
                          setScope(scVal);
                          if (scVal === 'photobooth' && activeTab === 'media') {
                            setActiveTab('booth');
                          }
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-[11px] font-bold border transition-colors cursor-pointer ${
                          scope === scVal
                            ? 'bg-[#D12730] dark:bg-[#D12730] border-[#D12730] text-white shadow-xs'
                            : 'bg-[#FAF7F0] dark:bg-[#282A2E] border-[#2B2B2B]/12 dark:border-white/12 text-[#5C6573] dark:text-[#C4C7C5] hover:text-[#1E2D4D] dark:hover:text-white'
                        }`}
                      >
                        <ScIcon size={12} />
                        <span>{scLbl}</span>
                      </button>
                    ))}
                  </div>
                  {(s?.uniqueBoothSessionsCount ?? 0) > 0 && (
                    <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/30 text-[11px] font-bold text-[#D12730] dark:text-red-300">
                      <Camera size={12} />
                      <span>{s?.uniqueBoothSessionsCount} sesi Photobooth aktif</span>
                    </span>
                  )}
                </div>

                {/* Main Tabs + CSV Export */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {(
                      [
                        ['viewers', Users, isId ? `Pengunjung & IP (${(data?.accountViewers.length || 0) + (data?.guestIpViewers.length || 0)})` : 'Viewers & IPs'],
                        ['booth', Camera, isId ? `Sesi Photobooth (${data?.boothSessions?.length || 0})` : `Photobooth (${data?.boothSessions?.length || 0})`],
                        ['media', Images, isId ? `Per Foto / Video (${data?.topMedia.length || 0})` : 'Per Media'],
                        ['breakdown', BarChart3, isId ? 'Grafik & Interaksi' : 'Breakdown'],
                        ['logs', Activity, isId ? `Log Aktivitas Live (${data?.recentLogs.length || 0})` : 'Live Logs'],
                      ] as const
                    ).map(([id, Icon, label]) => (
                      <button
                        key={id}
                        type="button"
                        onClick={() => setActiveTab(id)}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                          activeTab === id
                            ? 'bg-[#1E2D4D] dark:bg-[#004A77] text-white dark:text-[#C2E7FF]'
                            : 'bg-[#FAF7F0] dark:bg-[#282A2E] text-[#5C6573] dark:text-[#C4C7C5] hover:text-[#1E2D4D] dark:hover:text-white'
                        }`}
                      >
                        <Icon size={13.5} />
                        <span>{label}</span>
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => handleExportCsv(isId)}
                    disabled={!filteredLogs.length}
                    className="inline-flex items-center justify-center gap-1.5 px-4 py-2 rounded-xl bg-[#174C48] hover:bg-[#113936] disabled:opacity-50 text-white text-xs font-bold transition-colors cursor-pointer shrink-0"
                  >
                    <Download size={14} />
                    <span>{isId ? 'Unduh Log CSV (Excel)' : 'Export CSV'}</span>
                  </button>
                </div>

                {/* Search + Event Selector + Time Range */}
                <div className="grid grid-cols-1 md:grid-cols-12 gap-2.5 items-center">
                  <div className="md:col-span-5 relative">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-[#5C6573] dark:text-[#9AA0A6]" />
                    <input
                      id="analytics-search"
                      name="analyticsSearch"
                      type="text"
                      value={search}
                      onChange={(e) => setSearch(e.target.value)}
                      placeholder={isId ? 'Cari nama akun, email, IP address, atau nama file…' : 'Search account, email, IP, or filename…'}
                      className="w-full pl-8 pr-3 py-2 rounded-xl bg-[#FAF7F0] dark:bg-[#282A2E] border border-[#2B2B2B]/15 dark:border-white/15 text-xs font-medium text-[#1E2D4D] dark:text-[#E3E3E3] focus:outline-none focus:border-[#174C48] dark:focus:border-[#8AB4F8]"
                    />
                  </div>

                  <div className="md:col-span-4">
                    <select
                      id="analytics-event-filter"
                      name="analyticsEvent"
                      aria-label={isId ? 'Pilih acara' : 'Select event'}
                      value={eventSlug}
                      onChange={(e) => setEventSlug(e.target.value)}
                      className="w-full px-3 py-2 rounded-xl bg-[#FAF7F0] dark:bg-[#282A2E] border border-[#2B2B2B]/15 dark:border-white/15 text-xs font-semibold text-[#1E2D4D] dark:text-[#E3E3E3] focus:outline-none cursor-pointer"
                    >
                      <option value="">{isId ? 'Semua Acara' : 'All Events'}</option>
                      {(data?.events || []).map((ev) => (
                        <option key={ev.id} value={ev.slug}>
                          {ev.title} ({ev.mediaViews} view · {ev.totalActivities} aksi)
                        </option>
                      ))}
                    </select>
                  </div>

                  <div className="md:col-span-3 inline-flex bg-[#FAF7F0] dark:bg-[#282A2E] border border-[#2B2B2B]/10 dark:border-white/15 rounded-xl p-1 gap-1">
                    {(
                      [
                        ['24h', '24J'],
                        ['7d', '7H'],
                        ['30d', '30H'],
                        ['all', isId ? 'Semua' : 'All'],
                      ] as const
                    ).map(([val, lbl]) => (
                      <button
                        key={val}
                        type="button"
                        onClick={() => setRange(val)}
                        className={`flex-1 py-1 rounded-lg text-[11px] font-bold transition-colors cursor-pointer ${
                          range === val
                            ? 'bg-white dark:bg-[#004A77] text-[#1E2D4D] dark:text-[#C2E7FF] shadow-sm'
                            : 'text-[#5C6573] dark:text-[#9AA0A6] hover:text-[#1E2D4D] dark:hover:text-white'
                        }`}
                      >
                        {lbl}
                      </button>
                    ))}
                  </div>
                </div>
              </div>

              {loading ? (
                <div className="p-12 text-center text-xs font-semibold text-[#5C6573] dark:text-[#9AA0A6]">
                  {isId ? 'Memuat analitik galeri & interaksi pengunjung…' : 'Loading gallery analytics…'}
                </div>
              ) : activeTab === 'viewers' ? (
                /* TAB 1: VIEWERS BY ACCOUNT & GUEST IP */
                <div>
                  <div className="px-4 sm:px-5 py-3 bg-[#FAF7F0]/70 dark:bg-[#282A2E]/60 border-b border-[#2B2B2B]/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
                    <div className="inline-flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => setViewerSubTab('accounts')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                          viewerSubTab === 'accounts'
                            ? 'bg-emerald-600 text-white'
                            : 'bg-white dark:bg-[#1E1F22] text-[#5C6573] dark:text-[#C4C7C5] border border-[#2B2B2B]/10 dark:border-white/10'
                        }`}
                      >
                        <UserCheck size={13} />
                        <span>{isId ? `Akun Login (${filteredAccounts.length})` : `Signed-in (${filteredAccounts.length})`}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => setViewerSubTab('guests')}
                        className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-colors cursor-pointer inline-flex items-center gap-1.5 ${
                          viewerSubTab === 'guests'
                            ? 'bg-[#425D9A] text-white'
                            : 'bg-white dark:bg-[#1E1F22] text-[#5C6573] dark:text-[#C4C7C5] border border-[#2B2B2B]/10 dark:border-white/10'
                        }`}
                      >
                        <Globe size={13} />
                        <span>{isId ? `Tamu / IP Address (${filteredGuestIps.length})` : `Guest IPs (${filteredGuestIps.length})`}</span>
                      </button>
                    </div>
                    <span className="text-[11px] text-[#5C6573] dark:text-[#9AA0A6]">
                      {isId ? 'Klik baris mana saja untuk melihat daftar foto & jumlah view per file.' : 'Click any row to inspect viewed files and counts.'}
                    </span>
                  </div>

                  {viewerSubTab === 'accounts' ? (
                    filteredAccounts.length === 0 ? (
                      <div className="p-10 text-center text-xs text-[#5C6573] dark:text-[#9AA0A6]">
                        {isId ? 'Belum ada aktivitas galeri dari akun login pada rentang waktu ini.' : 'No signed-in viewer activity yet.'}
                      </div>
                    ) : (
                      <div className="overflow-x-auto">
                        <table className="w-full text-left text-xs">
                          <thead className="bg-[#FAF7F0] dark:bg-[#282A2E] border-b border-[#2B2B2B]/10 dark:border-white/10 text-[11px] font-bold text-[#5C6573] dark:text-[#C4C7C5]">
                            <tr>
                              <th className="py-3 pl-4 pr-3">{isId ? 'Akun Pengunjung' : 'Account'}</th>
                              <th className="py-3 px-3">IP Address & Perangkat</th>
                              <th className="py-3 px-3">{isId ? 'Total View' : 'Views'}</th>
                              <th className="py-3 px-3">{isId ? 'Interaksi Detail' : 'Interactions'}</th>
                              <th className="py-3 px-3">{isId ? 'Terakhir Aktif' : 'Last Active'}</th>
                              <th className="py-3 pl-3 pr-4 text-right">{isId ? 'Aksi' : 'Action'}</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-[#2B2B2B]/10 dark:divide-white/10">
                            {filteredAccounts.map((acc) => (
                              <tr
                                key={acc.userId}
                                onClick={() => setSelectedAccount(acc)}
                                className="hover:bg-[#FAF7F0]/75 dark:hover:bg-white/5 transition-colors cursor-pointer"
                              >
                                <td className="py-3 pl-4 pr-3">
                                  <div className="flex items-center gap-2.5 min-w-[210px]">
                                    <div className="w-10 h-10 rounded-xl overflow-hidden bg-[#174C48] text-white font-bold flex items-center justify-center shrink-0 text-xs">
                                      {acc.avatarUrl ? (
                                        <img
                                          src={acc.avatarUrl.startsWith('http') ? acc.avatarUrl : `${API_BASE}${acc.avatarUrl}`}
                                          alt={acc.name}
                                          className="w-full h-full object-cover"
                                        />
                                      ) : (
                                        acc.name.slice(0, 2).toUpperCase()
                                      )}
                                    </div>
                                    <div className="min-w-0">
                                      <div className="font-bold text-[#1E2D4D] dark:text-[#E3E3E3] truncate max-w-[200px] flex items-center gap-1.5">
                                        <span className="truncate">{acc.name}</span>
                                        {acc.flushedEventsCount > 0 && (
                                          <span
                                            title={isId ? `${acc.flushedEventsCount} aksi pra-login otomatis digabungkan dari localStorage` : 'Flushed from pre-login guest storage'}
                                            className="px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-500/20 text-violet-800 dark:text-violet-300 text-[9.5px] font-bold shrink-0"
                                          >
                                            +{acc.flushedEventsCount} flush
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[11px] text-[#5C6573] dark:text-[#9AA0A6] truncate max-w-[220px]">
                                        {acc.email}
                                      </div>
                                      {(acc.nim || acc.division) && (
                                        <div className="text-[10.5px] text-[#174C48] dark:text-[#8BEBD3] font-mono">
                                          {[acc.nim, acc.division].filter(Boolean).join(' · ')}
                                        </div>
                                      )}
                                    </div>
                                  </div>
                                </td>
                                <td className="py-3 px-3">
                                  <div className="font-mono font-bold text-[#1E2D4D] dark:text-[#E3E3E3]">
                                    {acc.lastIp}
                                    {acc.ipAddresses.length > 1 && (
                                      <span className="ml-1.5 text-[10px] font-sans font-semibold px-1.5 py-0.5 rounded bg-[#FAF7F0] dark:bg-[#282A2E] text-[#5C6573] dark:text-[#9AA0A6]">
                                        +{acc.ipAddresses.length - 1} IP
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10.5px] text-[#5C6573] dark:text-[#9AA0A6] mt-0.5">
                                    {acc.deviceSummary}
                                  </div>
                                </td>
                                <td className="py-3 px-3 whitespace-nowrap">
                                  <div className="font-extrabold text-[#1E2D4D] dark:text-[#E3E3E3] text-sm">
                                    {acc.mediaViews + acc.galleryViews}×
                                  </div>
                                  <div className="text-[10.5px] text-[#5C6573] dark:text-[#9AA0A6]">
                                    {acc.mediaViews} file ({acc.uniqueMediaViewedCount} unik) · {acc.galleryViews} galeri
                                  </div>
                                </td>
                                <td className="py-3 px-3">
                                  <div className="flex flex-wrap gap-1 max-w-[260px]">
                                    {(acc.downloads + acc.zipDownloads) > 0 && (
                                      <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold">
                                        ↓ {acc.downloads + acc.zipDownloads} unduh
                                      </span>
                                    )}
                                    {acc.zooms > 0 && (
                                      <span className="px-1.5 py-0.5 rounded bg-violet-50 dark:bg-violet-500/15 text-violet-800 dark:text-violet-300 text-[10px] font-bold">
                                        🔍 {acc.zooms} zoom
                                      </span>
                                    )}
                                    {acc.videoPlays > 0 && (
                                      <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                                        ▶ {acc.videoPlays} video
                                      </span>
                                    )}
                                    {acc.favorites > 0 && (
                                      <span className="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300 text-[10px] font-bold">
                                        ♥ {acc.favorites}
                                      </span>
                                    )}
                                    {(acc.shares + acc.driveOpens) > 0 && (
                                      <span className="px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-500/15 text-sky-800 dark:text-sky-300 text-[10px] font-bold">
                                        ↗ {acc.shares + acc.driveOpens} link
                                      </span>
                                    )}
                                    {acc.searches > 0 && (
                                      <span className="px-1.5 py-0.5 rounded bg-yellow-50 dark:bg-yellow-500/15 text-yellow-800 dark:text-yellow-300 text-[10px] font-bold">
                                        🔎 {acc.searches} cari
                                      </span>
                                    )}
                                  </div>
                                </td>
                                <td className="py-3 px-3 whitespace-nowrap text-[11px] text-[#5C6573] dark:text-[#9AA0A6]">
                                  {formatDateTime(acc.lastSeenAt, isId)}
                                </td>
                                <td className="py-3 pl-3 pr-4 text-right">
                                  <button
                                    type="button"
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      setSelectedAccount(acc);
                                    }}
                                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FAF7F0] dark:bg-[#282A2E] hover:bg-[#174C48] text-[#1E2D4D] dark:text-[#E3E3E3] hover:text-white font-bold text-[11px] transition-colors cursor-pointer"
                                  >
                                    <Eye size={12} />
                                    <span>{isId ? 'Detail' : 'Inspect'}</span>
                                  </button>
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    )
                  ) : filteredGuestIps.length === 0 ? (
                    <div className="p-10 text-center text-xs text-[#5C6573] dark:text-[#9AA0A6]">
                      {isId ? 'Belum ada pengunjung tamu (belum login) pada rentang waktu ini.' : 'No guest IP visits yet.'}
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#FAF7F0] dark:bg-[#282A2E] border-b border-[#2B2B2B]/10 dark:border-white/10 text-[11px] font-bold text-[#5C6573] dark:text-[#C4C7C5]">
                          <tr>
                            <th className="py-3 pl-4 pr-3">IP Address (Tamu)</th>
                            <th className="py-3 px-3">{isId ? 'Perangkat & Browser' : 'Device'}</th>
                            <th className="py-3 px-3">{isId ? 'Total View' : 'Views'}</th>
                            <th className="py-3 px-3">{isId ? 'Interaksi Detail' : 'Interactions'}</th>
                            <th className="py-3 px-3">{isId ? 'Terakhir Aktif' : 'Last Active'}</th>
                            <th className="py-3 pl-3 pr-4 text-right">{isId ? 'Aksi' : 'Action'}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#2B2B2B]/10 dark:divide-white/10">
                          {filteredGuestIps.map((g) => (
                            <tr
                              key={g.ipAddress}
                              onClick={() => setSelectedGuestIp(g)}
                              className="hover:bg-[#FAF7F0]/75 dark:hover:bg-white/5 transition-colors cursor-pointer"
                            >
                              <td className="py-3 pl-4 pr-3">
                                <div className="font-mono font-bold text-[#1E2D4D] dark:text-[#E3E3E3]">{g.ipAddress}</div>
                                <div className="text-[10.5px] text-[#5C6573] dark:text-[#9AA0A6]">
                                  {g.visitorIdsCount} sesi browser · belum login
                                </div>
                              </td>
                              <td className="py-3 px-3 text-[#5C6573] dark:text-[#C4C7C5]">{g.deviceSummary}</td>
                              <td className="py-3 px-3 whitespace-nowrap">
                                <div className="font-extrabold text-[#1E2D4D] dark:text-[#E3E3E3] text-sm">
                                  {g.mediaViews + g.galleryViews}×
                                </div>
                                <div className="text-[10.5px] text-[#5C6573] dark:text-[#9AA0A6]">
                                  {g.mediaViews} file ({g.uniqueMediaViewedCount} unik) · {g.galleryViews} galeri
                                </div>
                              </td>
                              <td className="py-3 px-3">
                                <div className="flex flex-wrap gap-1 max-w-[260px]">
                                  {g.downloads > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold">
                                      ↓ {g.downloads} unduh
                                    </span>
                                  )}
                                  {g.zooms > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-violet-50 dark:bg-violet-500/15 text-violet-800 dark:text-violet-300 text-[10px] font-bold">
                                      🔍 {g.zooms} zoom
                                    </span>
                                  )}
                                  {g.videoPlays > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                                      ▶ {g.videoPlays} video
                                    </span>
                                  )}
                                  {(g.shares + g.driveOpens) > 0 && (
                                    <span className="px-1.5 py-0.5 rounded bg-sky-50 dark:bg-sky-500/15 text-sky-800 dark:text-sky-300 text-[10px] font-bold">
                                      ↗ {g.shares + g.driveOpens} link
                                    </span>
                                  )}
                                  <span className="text-[10px] text-[#5C6573] dark:text-[#9AA0A6] font-semibold">
                                    Total {g.totalInteractions} aksi
                                  </span>
                                </div>
                              </td>
                              <td className="py-3 px-3 whitespace-nowrap text-[11px] text-[#5C6573] dark:text-[#9AA0A6]">
                                {formatDateTime(g.lastSeenAt, isId)}
                              </td>
                              <td className="py-3 pl-3 pr-4 text-right">
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setSelectedGuestIp(g);
                                  }}
                                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#FAF7F0] dark:bg-[#282A2E] hover:bg-[#174C48] text-[#1E2D4D] dark:text-[#E3E3E3] hover:text-white font-bold text-[11px] transition-colors cursor-pointer"
                                >
                                  <Eye size={12} />
                                  <span>{isId ? 'Detail' : 'Inspect'}</span>
                                </button>
                              </td>
                            </tr>
                          ))}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              ) : activeTab === 'booth' ? (
                /* TAB 2: PHOTOBOOTH SESSIONS (TAB PUBLIK & KLAIM QR) */
                filteredBoothSessions.length === 0 ? (
                  <div className="p-10 text-center text-xs text-[#5C6573] dark:text-[#9AA0A6]">
                    {isId ? 'Belum ada aktivitas sesi Photobooth pada rentang waktu ini.' : 'No Photobooth session activity recorded yet.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#FAF7F0] dark:bg-[#282A2E] border-b border-[#2B2B2B]/10 dark:border-white/10 text-[11px] font-bold text-[#5C6573] dark:text-[#C4C7C5]">
                        <tr>
                          <th className="py-3 pl-4 pr-3">{isId ? 'Sesi Photobooth' : 'Booth Session'}</th>
                          <th className="py-3 px-3">{isId ? 'Kanal Akses' : 'Channels'}</th>
                          <th className="py-3 px-3">{isId ? 'View & QR' : 'Views & QR'}</th>
                          <th className="py-3 px-3">{isId ? 'Akun & IP' : 'Accounts & IPs'}</th>
                          <th className="py-3 px-3">{isId ? 'Unduh / Video / Edit Studio' : 'Studio Activity'}</th>
                          <th className="py-3 px-3">{isId ? 'Terakhir Aktif' : 'Last Active'}</th>
                          <th className="py-3 pl-3 pr-4 text-right">{isId ? 'Aksi' : 'Inspect'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#2B2B2B]/10 dark:divide-white/10">
                        {filteredBoothSessions.map((b) => (
                          <tr
                            key={b.sessionKey}
                            onClick={() => setSelectedBoothSession(b)}
                            className="hover:bg-[#FAF7F0]/75 dark:hover:bg-white/5 transition-colors cursor-pointer"
                          >
                            <td className="py-3 pl-4 pr-3">
                              <div className="min-w-[180px]">
                                <div className="flex items-center gap-2">
                                  <span className="px-2 py-0.5 rounded-md bg-[#1E2D4D] dark:bg-[#004A77] text-white dark:text-[#C2E7FF] font-mono text-[11px] font-extrabold">
                                    #{b.shortCode}
                                  </span>
                                  <span className="font-bold text-[#1E2D4D] dark:text-[#E3E3E3] truncate max-w-[140px]">
                                    {b.style}
                                  </span>
                                </div>
                                <div className="text-[10.5px] text-[#5C6573] dark:text-[#9AA0A6] mt-0.5 truncate max-w-[230px]">
                                  {b.eventTitle || b.eventSlug || 'Photobooth'} · {b.layout}
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex flex-wrap gap-1">
                                {b.channels.includes('qr_claim') && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-red-50 dark:bg-red-500/15 text-[#D12730] dark:text-red-300 border border-red-200 dark:border-red-500/30 text-[10px] font-bold">
                                    <QrCode size={10} /> Klaim QR
                                  </span>
                                )}
                                {(b.channels.includes('photobooth_tab') || b.channels.includes('public_photobooth_tab')) && (
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-blue-50 dark:bg-blue-500/15 text-blue-800 dark:text-blue-300 border border-blue-200 dark:border-blue-500/30 text-[10px] font-bold">
                                    <Camera size={10} /> Tab Publik
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap">
                              <div className="font-extrabold text-sm text-[#1E2D4D] dark:text-[#E3E3E3]">
                                {b.views}× view
                              </div>
                              {b.qrUnlocks > 0 && (
                                <div className="text-[10.5px] text-[#D12730] dark:text-red-300 font-semibold">
                                  {b.qrUnlocks}× buka QR
                                </div>
                              )}
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap text-[11px] text-[#5C6573] dark:text-[#C4C7C5]">
                              <div><strong className="text-[#1E2D4D] dark:text-[#E3E3E3]">{b.uniqueAccounts}</strong> akun</div>
                              <div><strong className="text-[#1E2D4D] dark:text-[#E3E3E3]">{b.uniqueIps}</strong> IP</div>
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex flex-wrap gap-1 max-w-[240px]">
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold">
                                  ↓ {b.downloads} HD
                                </span>
                                {b.zipDownloads > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-teal-50 dark:bg-teal-500/15 text-teal-800 dark:text-teal-300 text-[10px] font-bold">
                                    ZIP {b.zipDownloads}×
                                  </span>
                                )}
                                {b.videoPlays > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                                    ▶ {b.videoPlays}
                                  </span>
                                )}
                                {b.studioEdits > 0 && (
                                  <span className="inline-flex items-center gap-0.5 px-1.5 py-0.5 rounded bg-purple-50 dark:bg-purple-500/15 text-purple-800 dark:text-purple-300 text-[10px] font-bold">
                                    <Wand2 size={10} /> {b.studioEdits} edit
                                  </span>
                                )}
                                {b.sharesAndLinks > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-fuchsia-50 dark:bg-fuchsia-500/15 text-fuchsia-800 dark:text-fuchsia-300 text-[10px] font-bold">
                                    ↗ {b.sharesAndLinks}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap text-[11px] text-[#5C6573] dark:text-[#9AA0A6]">
                              {formatDateTime(b.lastSeenAt, isId)}
                            </td>
                            <td className="py-3 pl-3 pr-4 text-right">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedBoothSession(b);
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#D12730] hover:bg-[#B81F28] text-white font-bold text-[11px] transition-colors cursor-pointer"
                              >
                                <Users size={12} />
                                <span>{isId ? 'Detail Sesi' : 'Inspect'}</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              ) : activeTab === 'media' ? (
                /* TAB 2: TOP MEDIA + WHO VIEWED EACH FILE */
                filteredMedia.length === 0 ? (
                  <div className="p-10 text-center text-xs text-[#5C6573] dark:text-[#9AA0A6]">
                    {isId ? 'Belum ada data view per foto/video pada rentang ini.' : 'No per-media analytics recorded yet.'}
                  </div>
                ) : (
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs">
                      <thead className="bg-[#FAF7F0] dark:bg-[#282A2E] border-b border-[#2B2B2B]/10 dark:border-white/10 text-[11px] font-bold text-[#5C6573] dark:text-[#C4C7C5]">
                        <tr>
                          <th className="py-3 pl-4 pr-3">{isId ? 'Foto / Video' : 'Media'}</th>
                          <th className="py-3 px-3">{isId ? 'Total View' : 'Views'}</th>
                          <th className="py-3 px-3">{isId ? 'Penonton Unik' : 'Unique Viewers'}</th>
                          <th className="py-3 px-3">{isId ? 'Unduh / Zoom / Play' : 'Actions'}</th>
                          <th className="py-3 px-3">{isId ? 'Dilihat Oleh' : 'Viewed By'}</th>
                          <th className="py-3 pl-3 pr-4 text-right">{isId ? 'Aksi' : 'Inspect'}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-[#2B2B2B]/10 dark:divide-white/10">
                        {filteredMedia.map((m) => (
                          <tr
                            key={m.mediaId}
                            onClick={() => setSelectedTopMedia(m)}
                            className="hover:bg-[#FAF7F0]/75 dark:hover:bg-white/5 transition-colors cursor-pointer"
                          >
                            <td className="py-3 pl-4 pr-3">
                              <div className="flex items-center gap-3 min-w-[220px]">
                                <img
                                  src={`${API_BASE}${m.thumbnailUrl}`}
                                  alt={m.originalName || `#${m.mediaId}`}
                                  className="w-12 h-12 rounded-xl object-cover border border-[#2B2B2B]/10 dark:border-white/15 shrink-0 bg-[#131314]"
                                  loading="lazy"
                                />
                                <div className="min-w-0">
                                  <div className="font-bold text-[#1E2D4D] dark:text-[#E3E3E3] truncate max-w-[220px] flex items-center gap-1.5">
                                    <span className="truncate">{(m.originalName || `#${m.mediaId}`).split('/').pop()}</span>
                                    {m.isBoothMedia && (
                                      <span className="px-1.5 py-0.5 rounded bg-[#D12730] text-white text-[9px] font-extrabold uppercase tracking-wider shrink-0">
                                        BOOTH
                                      </span>
                                    )}
                                  </div>
                                  <div className="text-[10.5px] text-[#5C6573] dark:text-[#9AA0A6] truncate">
                                    {m.type} · {m.eventTitle || m.eventSlug || 'Galeri'}
                                  </div>
                                </div>
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <span className="font-extrabold text-sm text-[#1E2D4D] dark:text-[#E3E3E3]">{m.views}×</span>
                            </td>
                            <td className="py-3 px-3 whitespace-nowrap text-[11px] text-[#5C6573] dark:text-[#C4C7C5]">
                              <div><strong className="text-[#1E2D4D] dark:text-[#E3E3E3]">{m.uniqueAccounts}</strong> akun</div>
                              <div><strong className="text-[#1E2D4D] dark:text-[#E3E3E3]">{m.uniqueIps}</strong> IP</div>
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex flex-wrap gap-1">
                                <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300 text-[10px] font-bold">
                                  ↓ {m.downloads}
                                </span>
                                <span className="px-1.5 py-0.5 rounded bg-violet-50 dark:bg-violet-500/15 text-violet-800 dark:text-violet-300 text-[10px] font-bold">
                                  🔍 {m.zooms}
                                </span>
                                {m.type === 'VIDEO' && (
                                  <span className="px-1.5 py-0.5 rounded bg-amber-50 dark:bg-amber-500/15 text-amber-800 dark:text-amber-300 text-[10px] font-bold">
                                    ▶ {m.videoPlays}
                                  </span>
                                )}
                                {(m.favorites + m.shares + m.driveOpens) > 0 && (
                                  <span className="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-500/15 text-rose-800 dark:text-rose-300 text-[10px] font-bold">
                                    ♥/↗ {m.favorites + m.shares + m.driveOpens}
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 px-3">
                              <div className="flex flex-wrap gap-1 max-w-[260px]">
                                {m.viewers.slice(0, 3).map((v) => (
                                  <span
                                    key={v.key}
                                    className={`px-2 py-0.5 rounded-full text-[10px] font-semibold truncate max-w-[140px] ${
                                      v.kind === 'USER'
                                        ? 'bg-emerald-50 dark:bg-emerald-500/15 text-emerald-800 dark:text-emerald-300'
                                        : 'bg-[#F1F3F4] dark:bg-[#282A2E] text-[#5C6573] dark:text-[#C4C7C5] font-mono'
                                    }`}
                                  >
                                    {v.kind === 'USER' ? `${v.name.split(' ')[0]} (${v.viewCount}×)` : `${v.ipAddress} (${v.viewCount}×)`}
                                  </span>
                                ))}
                                {m.viewers.length > 3 && (
                                  <span className="text-[10px] font-bold text-[#425D9A] dark:text-[#8AB4F8]">
                                    +{m.viewers.length - 3} lainnya
                                  </span>
                                )}
                              </div>
                            </td>
                            <td className="py-3 pl-3 pr-4 text-right">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setSelectedTopMedia(m);
                                }}
                                className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#84254F] hover:bg-[#6E1D41] text-white font-bold text-[11px] transition-colors cursor-pointer"
                              >
                                <Users size={12} />
                                <span>{isId ? 'Siapa Saja?' : 'Viewers'}</span>
                              </button>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )
              ) : activeTab === 'breakdown' ? (
                /* TAB 3: INTERACTION BREAKDOWN, DAILY TREND, DEVICE/BROWSER */
                <div className="p-4 sm:p-6 grid grid-cols-1 lg:grid-cols-12 gap-6">
                  {/* Interaction Distribution */}
                  <div className="lg:col-span-6 space-y-3">
                    <h3 className="text-xs font-bold uppercase tracking-wider text-[#5C6573] dark:text-[#9AA0A6]">
                      {isId ? 'Distribusi Seluruh Interaksi Galeri' : 'All Gallery Interactions'}
                    </h3>
                    {(data?.actionBreakdown || []).length === 0 ? (
                      <p className="text-xs text-[#5C6573] dark:text-[#9AA0A6]">Belum ada interaksi terekam.</p>
                    ) : (
                      <div className="space-y-2.5">
                        {(data?.actionBreakdown || []).map((row) => {
                          const pct = Math.max(4, Math.round((row.count / maxActionCount) * 100));
                          const meta = ACTION_META[row.action];
                          return (
                            <div key={row.action} className="space-y-1">
                              <div className="flex items-center justify-between text-xs">
                                <span className={`px-2 py-0.5 rounded-md border text-[11px] font-bold ${meta?.color || 'bg-slate-100 text-slate-700'}`}>
                                  {formatActionLabel(row.action, isId)}
                                </span>
                                <span className="font-mono font-bold text-[#1E2D4D] dark:text-[#E3E3E3]">
                                  {row.count}×
                                </span>
                              </div>
                              <div className="h-2 rounded-full bg-[#FAF7F0] dark:bg-[#282A2E] overflow-hidden">
                                <div
                                  className="h-full rounded-full bg-[#174C48] dark:bg-[#8BEBD3]"
                                  style={{ width: `${pct}%` }}
                                />
                              </div>
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  {/* Daily Trend + Device/Browser */}
                  <div className="lg:col-span-6 space-y-6">
                    <div className="space-y-3">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#5C6573] dark:text-[#9AA0A6]">
                        {isId ? 'Tren Aktivitas Harian (14 Hari Terakhir)' : 'Daily Activity Trend'}
                      </h3>
                      {(data?.dailyTrends || []).length === 0 ? (
                        <p className="text-xs text-[#5C6573] dark:text-[#9AA0A6]">Belum ada tren harian.</p>
                      ) : (
                        <div className="space-y-2.5">
                          {(data?.dailyTrends || []).map((d) => {
                            const pct = Math.max(4, Math.round((d.totalInteractions / maxDailyInteractions) * 100));
                            return (
                              <div key={d.date} className="space-y-1">
                                <div className="flex items-center justify-between gap-2 text-xs">
                                  <div className="flex items-center gap-2 min-w-0">
                                    <span className="font-mono text-[11px] font-bold text-[#1E2D4D] dark:text-[#E3E3E3] shrink-0">
                                      {d.date}
                                    </span>
                                    <span className="text-[11px] text-[#5C6573] dark:text-[#9AA0A6] truncate">
                                      {d.galleryViews + d.mediaViews} view · {d.downloads} unduh · {d.uniqueIps} IP
                                    </span>
                                  </div>
                                  <span className="font-mono font-bold text-[#1E2D4D] dark:text-[#E3E3E3] shrink-0">
                                    {d.totalInteractions}×
                                  </span>
                                </div>
                                <div className="h-2 rounded-full bg-[#FAF7F0] dark:bg-[#282A2E] overflow-hidden">
                                  <div
                                    className="h-full rounded-full bg-[#425D9A] dark:bg-[#8AB4F8]"
                                    style={{ width: `${pct}%` }}
                                  />
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      )}
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                      <div className="rounded-2xl bg-[#FAF7F0] dark:bg-[#282A2E] p-4 space-y-2.5">
                        <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#5C6573] dark:text-[#9AA0A6]">
                          {isId ? 'Perangkat Pengunjung' : 'Devices'}
                        </h4>
                        {[
                          { label: 'Mobile', count: data?.deviceBreakdown?.MOBILE || 0, icon: Smartphone },
                          { label: 'Desktop', count: data?.deviceBreakdown?.DESKTOP || 0, icon: Monitor },
                          { label: 'Tablet', count: data?.deviceBreakdown?.TABLET || 0, icon: Tablet },
                        ].map((item) => {
                          const Icon = item.icon;
                          const pct = Math.round((item.count / totalDevices) * 100);
                          return (
                            <div key={item.label} className="flex items-center justify-between text-xs">
                              <span className="inline-flex items-center gap-1.5 font-semibold text-[#1E2D4D] dark:text-[#E3E3E3]">
                                <Icon size={13} className="text-[#174C48] dark:text-[#8BEBD3]" />
                                {item.label}
                              </span>
                              <span className="font-mono text-[#5C6573] dark:text-[#C4C7C5]">
                                {item.count} ({pct}%)
                              </span>
                            </div>
                          );
                        })}
                      </div>

                      <div className="rounded-2xl bg-[#FAF7F0] dark:bg-[#282A2E] p-4 space-y-2">
                        <h4 className="text-[11px] font-bold uppercase tracking-wider text-[#5C6573] dark:text-[#9AA0A6]">
                          Browser Teratas
                        </h4>
                        {(data?.browserBreakdown || []).slice(0, 5).map((b) => (
                          <div key={b.browser} className="flex items-center justify-between text-xs">
                            <span className="font-semibold text-[#1E2D4D] dark:text-[#E3E3E3]">{b.browser}</span>
                            <span className="font-mono text-[#5C6573] dark:text-[#C4C7C5]">{b.count}×</span>
                          </div>
                        ))}
                      </div>
                    </div>
                  </div>
                </div>
              ) : (
                /* TAB 4: LIVE CHRONOLOGICAL AUDIT LOGS */
                <div>
                  <div className="px-4 sm:px-5 py-3 bg-[#FAF7F0]/70 dark:bg-[#282A2E]/60 border-b border-[#2B2B2B]/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-[11px] font-bold text-[#5C6573] dark:text-[#9AA0A6]">Filter Aksi:</span>
                      <select
                        id="analytics-action-filter"
                        name="analyticsAction"
                        aria-label={isId ? 'Filter aksi' : 'Filter action'}
                        value={logActionFilter}
                        onChange={(e) => setLogActionFilter(e.target.value)}
                        className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#1E1F22] border border-[#2B2B2B]/15 dark:border-white/15 text-xs font-semibold text-[#1E2D4D] dark:text-[#E3E3E3] cursor-pointer"
                      >
                        <option value="">{isId ? 'Semua Aksi' : 'All Actions'}</option>
                        {Object.keys(ACTION_META).map((act) => (
                          <option key={act} value={act}>
                            {formatActionLabel(act, isId)}
                          </option>
                        ))}
                      </select>
                    </div>
                    <span className="text-[11px] text-[#5C6573] dark:text-[#9AA0A6]">
                      Menampilkan {filteredLogs.length} log terbaru
                    </span>
                  </div>

                  {filteredLogs.length === 0 ? (
                    <div className="p-10 text-center text-xs text-[#5C6573] dark:text-[#9AA0A6]">
                      Belum ada log aktivitas yang cocok dengan filter.
                    </div>
                  ) : (
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#FAF7F0] dark:bg-[#282A2E] border-b border-[#2B2B2B]/10 dark:border-white/10 text-[11px] font-bold text-[#5C6573] dark:text-[#C4C7C5]">
                          <tr>
                            <th className="py-2.5 pl-4 pr-3">Waktu</th>
                            <th className="py-2.5 px-3">Pengunjung</th>
                            <th className="py-2.5 px-3">IP Address</th>
                            <th className="py-2.5 px-3">Aksi</th>
                            <th className="py-2.5 px-3">Target File / Detail</th>
                            <th className="py-2.5 pl-3 pr-4">Perangkat</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#2B2B2B]/10 dark:divide-white/10">
                          {filteredLogs.map((l) => {
                            const meta = ACTION_META[l.action];
                            return (
                              <tr key={l.id} className="hover:bg-[#FAF7F0]/60 dark:hover:bg-white/5">
                                <td className="py-2.5 pl-4 pr-3 whitespace-nowrap font-mono text-[11px] text-[#5C6573] dark:text-[#9AA0A6]">
                                  {formatDateTime(l.occurredAt, isId)}
                                </td>
                                <td className="py-2.5 px-3">
                                  {l.user ? (
                                    <div>
                                      <div className="font-bold text-[#1E2D4D] dark:text-[#E3E3E3] flex items-center gap-1.5">
                                        <span>{l.user.name}</span>
                                        {l.flushedFromGuest && (
                                          <span className="px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-500/20 text-violet-800 dark:text-violet-300 text-[9px] font-bold">
                                            Flushed
                                          </span>
                                        )}
                                      </div>
                                      <div className="text-[10.5px] text-[#5C6573] dark:text-[#9AA0A6]">{l.user.email}</div>
                                    </div>
                                  ) : (
                                    <span className="italic text-[#5C6573] dark:text-[#9AA0A6]">Tamu (Guest)</span>
                                  )}
                                </td>
                                <td className="py-2.5 px-3 font-mono font-semibold text-[#1E2D4D] dark:text-[#E3E3E3] whitespace-nowrap">
                                  {l.ipAddress}
                                </td>
                                <td className="py-2.5 px-3 whitespace-nowrap">
                                  <span className={`inline-flex px-2 py-0.5 rounded-md border text-[10.5px] font-bold ${meta?.color || 'bg-slate-100 text-slate-700'}`}>
                                    {formatActionLabel(l.action, isId)}
                                  </span>
                                </td>
                                <td className="py-2.5 px-3">
                                  <div className="flex items-center gap-2 min-w-[160px]">
                                    {l.media && (
                                      <img
                                        src={`${API_BASE}${l.media.thumbnailUrl}`}
                                        alt=""
                                        className="w-7 h-7 rounded object-cover shrink-0 bg-[#131314]"
                                        loading="lazy"
                                      />
                                    )}
                                    <div className="min-w-0">
                                      {l.media && (
                                        <div className="font-semibold text-[#1E2D4D] dark:text-[#E3E3E3] truncate max-w-[180px]">
                                          {(l.media.originalName || `#${l.media.id}`).split('/').pop()}
                                        </div>
                                      )}
                                      <div className="text-[10.5px] text-[#5C6573] dark:text-[#9AA0A6] truncate max-w-[200px]">
                                        {formatMetadataSummary(l.metadata)}
                                      </div>
                                    </div>
                                  </div>
                                </td>
                                <td className="py-2.5 pl-3 pr-4 whitespace-nowrap text-[11px] text-[#5C6573] dark:text-[#9AA0A6]">
                                  {[l.deviceType, l.browser, l.os].filter(Boolean).join(' · ')}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  )}
                </div>
              )}
            </section>

            {/* DRAWER 1: ACCOUNT VIEWER DETAIL */}
            {selectedAccount && (
              <div
                className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex justify-end"
                onClick={() => setSelectedAccount(null)}
              >
                <aside
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-xl bg-white dark:bg-[#1E1F22] text-[#1E2D4D] dark:text-[#E3E3E3] h-full overflow-y-auto shadow-2xl flex flex-col"
                >
                  <div className="sticky top-0 z-10 bg-white/95 dark:bg-[#1E1F22]/95 backdrop-blur-md border-b border-[#2B2B2B]/10 dark:border-white/10 p-4 sm:p-5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="font-display text-lg font-extrabold truncate">{selectedAccount.name}</h2>
                      <p className="text-xs text-[#5C6573] dark:text-[#9AA0A6] truncate">
                        {selectedAccount.email} · {selectedAccount.totalInteractions} total interaksi
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedAccount(null)}
                      className="w-9 h-9 rounded-full hover:bg-[#FAF7F0] dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div className="p-4 sm:p-5 space-y-5 flex-1 text-xs">
                    <div className="rounded-2xl bg-[#FAF7F0] dark:bg-[#282A2E] p-4 space-y-3">
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <div className="text-[10px] uppercase font-bold text-[#5C6573] dark:text-[#9AA0A6]">IP Address Digunakan</div>
                          <div className="mt-1 flex flex-wrap gap-1">
                            {selectedAccount.ipAddresses.map((ip) => (
                              <span key={ip} className="px-2 py-0.5 rounded bg-white dark:bg-[#1E1F22] font-mono font-bold text-[11px]">
                                {ip}
                              </span>
                            ))}
                          </div>
                        </div>
                        <div>
                          <div className="text-[10px] uppercase font-bold text-[#5C6573] dark:text-[#9AA0A6]">Perangkat Terakhir</div>
                          <div className="mt-1 font-semibold">{selectedAccount.deviceSummary}</div>
                        </div>
                      </div>
                      <div className="grid grid-cols-4 gap-2 pt-2 border-t border-[#2B2B2B]/10 dark:border-white/10 text-center">
                        <div className="p-2 rounded-xl bg-white dark:bg-[#1E1F22]">
                          <div className="text-base font-extrabold">{selectedAccount.mediaViews}</div>
                          <div className="text-[10px] text-[#5C6573] dark:text-[#9AA0A6]">View File</div>
                        </div>
                        <div className="p-2 rounded-xl bg-white dark:bg-[#1E1F22]">
                          <div className="text-base font-extrabold text-emerald-600 dark:text-emerald-400">
                            {selectedAccount.downloads + selectedAccount.zipDownloads}
                          </div>
                          <div className="text-[10px] text-[#5C6573] dark:text-[#9AA0A6]">Unduh</div>
                        </div>
                        <div className="p-2 rounded-xl bg-white dark:bg-[#1E1F22]">
                          <div className="text-base font-extrabold text-violet-600 dark:text-violet-400">
                            {selectedAccount.zooms}
                          </div>
                          <div className="text-[10px] text-[#5C6573] dark:text-[#9AA0A6]">Zoom</div>
                        </div>
                        <div className="p-2 rounded-xl bg-white dark:bg-[#1E1F22]">
                          <div className="text-base font-extrabold text-amber-600 dark:text-amber-400">
                            {selectedAccount.videoPlays}
                          </div>
                          <div className="text-[10px] text-[#5C6573] dark:text-[#9AA0A6]">Putar Video</div>
                        </div>
                      </div>
                      {selectedAccount.flushedEventsCount > 0 && (
                        <div className="px-3 py-2 rounded-xl bg-violet-50 dark:bg-violet-500/15 text-violet-800 dark:text-violet-300 font-semibold">
                          ✓ Termasuk {selectedAccount.flushedEventsCount} aktivitas sebelum login yang otomatis di-flush dari localStorage saat masuk akun.
                        </div>
                      )}
                    </div>

                    <div className="space-y-2.5">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#5C6573] dark:text-[#9AA0A6]">
                        Foto & Video yang Dilihat / Diinteraksikan ({selectedAccount.topMedia.length})
                      </h3>
                      <div className="space-y-2">
                        {selectedAccount.topMedia.map((m) => (
                          <Link
                            key={m.mediaId}
                            href={m.eventSlug ? `/events/${encodeURIComponent(m.eventSlug)}?file=${m.mediaId}` : '#'}
                            target="_blank"
                            className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[#FAF7F0] dark:bg-[#282A2E] hover:border-[#174C48] border border-transparent transition-colors"
                          >
                            <div className="flex items-center gap-2.5 min-w-0">
                              <img
                                src={`${API_BASE}${m.thumbnailUrl}`}
                                alt=""
                                className="w-11 h-11 rounded-lg object-cover shrink-0 bg-[#131314]"
                              />
                              <div className="min-w-0">
                                <div className="font-bold truncate">{(m.originalName || `#${m.mediaId}`).split('/').pop()}</div>
                                <div className="text-[10.5px] text-[#5C6573] dark:text-[#9AA0A6]">
                                  {formatDateTime(m.lastSeenAt, isId)}
                                </div>
                              </div>
                            </div>
                            <div className="flex flex-wrap justify-end gap-1 shrink-0">
                              <span className="px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-500/20 text-blue-800 dark:text-blue-300 font-bold text-[10.5px]">
                                {m.viewCount}× lihat
                              </span>
                              {m.downloadCount > 0 && (
                                <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 font-bold text-[10.5px]">
                                  {m.downloadCount}× unduh
                                </span>
                              )}
                              {m.zoomCount > 0 && (
                                <span className="px-2 py-0.5 rounded bg-violet-100 dark:bg-violet-500/20 text-violet-800 dark:text-violet-300 font-bold text-[10.5px]">
                                  {m.zoomCount}× zoom
                                </span>
                              )}
                              {m.videoPlayCount > 0 && (
                                <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 font-bold text-[10.5px]">
                                  {m.videoPlayCount}× play
                                </span>
                              )}
                            </div>
                          </Link>
                        ))}
                      </div>
                    </div>
                  </div>
                </aside>
              </div>
            )}

            {/* DRAWER 2: GUEST IP VIEWER DETAIL */}
            {selectedGuestIp && (
              <div
                className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex justify-end"
                onClick={() => setSelectedGuestIp(null)}
              >
                <aside
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-xl bg-white dark:bg-[#1E1F22] text-[#1E2D4D] dark:text-[#E3E3E3] h-full overflow-y-auto shadow-2xl flex flex-col"
                >
                  <div className="sticky top-0 z-10 bg-white/95 dark:bg-[#1E1F22]/95 backdrop-blur-md border-b border-[#2B2B2B]/10 dark:border-white/10 p-4 sm:p-5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="font-mono text-lg font-extrabold truncate">{selectedGuestIp.ipAddress}</h2>
                      <p className="text-xs text-[#5C6573] dark:text-[#9AA0A6]">
                        Pengunjung Tamu (Belum Login) · {selectedGuestIp.deviceSummary}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedGuestIp(null)}
                      className="w-9 h-9 rounded-full hover:bg-[#FAF7F0] dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div className="p-4 sm:p-5 space-y-4 flex-1 text-xs">
                    <div className="grid grid-cols-4 gap-2 text-center">
                      <div className="p-3 rounded-xl bg-[#FAF7F0] dark:bg-[#282A2E]">
                        <div className="text-base font-extrabold">{selectedGuestIp.mediaViews + selectedGuestIp.galleryViews}</div>
                        <div className="text-[10px] text-[#5C6573] dark:text-[#9AA0A6]">Total View</div>
                      </div>
                      <div className="p-3 rounded-xl bg-[#FAF7F0] dark:bg-[#282A2E]">
                        <div className="text-base font-extrabold text-emerald-600 dark:text-emerald-400">{selectedGuestIp.downloads}</div>
                        <div className="text-[10px] text-[#5C6573] dark:text-[#9AA0A6]">Unduh</div>
                      </div>
                      <div className="p-3 rounded-xl bg-[#FAF7F0] dark:bg-[#282A2E]">
                        <div className="text-base font-extrabold text-violet-600 dark:text-violet-400">{selectedGuestIp.zooms}</div>
                        <div className="text-[10px] text-[#5C6573] dark:text-[#9AA0A6]">Zoom</div>
                      </div>
                      <div className="p-3 rounded-xl bg-[#FAF7F0] dark:bg-[#282A2E]">
                        <div className="text-base font-extrabold text-amber-600 dark:text-amber-400">{selectedGuestIp.videoPlays}</div>
                        <div className="text-[10px] text-[#5C6573] dark:text-[#9AA0A6]">Putar Video</div>
                      </div>
                    </div>

                    <div className="space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#5C6573] dark:text-[#9AA0A6]">
                        Foto & Video yang Dibuka oleh IP Ini ({selectedGuestIp.topMedia.length})
                      </h3>
                      {selectedGuestIp.topMedia.map((m) => (
                        <Link
                          key={m.mediaId}
                          href={m.eventSlug ? `/events/${encodeURIComponent(m.eventSlug)}?file=${m.mediaId}` : '#'}
                          target="_blank"
                          className="flex items-center justify-between gap-3 p-2.5 rounded-xl bg-[#FAF7F0] dark:bg-[#282A2E]"
                        >
                          <div className="flex items-center gap-2.5 min-w-0">
                            <img src={`${API_BASE}${m.thumbnailUrl}`} alt="" className="w-11 h-11 rounded-lg object-cover shrink-0 bg-[#131314]" />
                            <div className="min-w-0">
                              <div className="font-bold truncate">{(m.originalName || `#${m.mediaId}`).split('/').pop()}</div>
                              <div className="text-[10.5px] text-[#5C6573] dark:text-[#9AA0A6]">{formatDateTime(m.lastSeenAt, isId)}</div>
                            </div>
                          </div>
                          <div className="flex flex-wrap justify-end gap-1 shrink-0">
                            <span className="px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-500/20 text-blue-800 dark:text-blue-300 font-bold text-[10.5px]">
                              {m.viewCount}× lihat
                            </span>
                            {m.downloadCount > 0 && (
                              <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 font-bold text-[10.5px]">
                                {m.downloadCount}× unduh
                              </span>
                            )}
                            {m.zoomCount > 0 && (
                              <span className="px-2 py-0.5 rounded bg-violet-100 dark:bg-violet-500/20 text-violet-800 dark:text-violet-300 font-bold text-[10.5px]">
                                {m.zoomCount}× zoom
                              </span>
                            )}
                          </div>
                        </Link>
                      ))}
                    </div>
                  </div>
                </aside>
              </div>
            )}

            {/* DRAWER 3: PER-MEDIA VIEWERS DRILLDOWN (EXACTLY WHO VIEWED THIS PHOTO & HOW MANY TIMES!) */}
            {selectedTopMedia && (
              <div
                className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex justify-end"
                onClick={() => setSelectedTopMedia(null)}
              >
                <aside
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-xl bg-white dark:bg-[#1E1F22] text-[#1E2D4D] dark:text-[#E3E3E3] h-full overflow-y-auto shadow-2xl flex flex-col"
                >
                  <div className="sticky top-0 z-10 bg-white/95 dark:bg-[#1E1F22]/95 backdrop-blur-md border-b border-[#2B2B2B]/10 dark:border-white/10 p-4 sm:p-5 flex items-center justify-between gap-3">
                    <div className="flex items-center gap-3 min-w-0">
                      <img
                        src={`${API_BASE}${selectedTopMedia.thumbnailUrl}`}
                        alt=""
                        className="w-12 h-12 rounded-xl object-cover shrink-0 bg-[#131314]"
                      />
                      <div className="min-w-0">
                        <h2 className="font-display text-base font-extrabold truncate">
                          {(selectedTopMedia.originalName || `#${selectedTopMedia.mediaId}`).split('/').pop()}
                        </h2>
                        <p className="text-xs text-[#5C6573] dark:text-[#9AA0A6]">
                          {selectedTopMedia.views}× dilihat · {selectedTopMedia.downloads}× unduh · {selectedTopMedia.zooms}× zoom
                        </p>
                      </div>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedTopMedia(null)}
                      className="w-9 h-9 rounded-full hover:bg-[#FAF7F0] dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div className="p-4 sm:p-5 space-y-4 flex-1 text-xs">
                    {selectedTopMedia.eventSlug && (
                      <Link
                        href={`/events/${encodeURIComponent(selectedTopMedia.eventSlug)}?file=${selectedTopMedia.mediaId}`}
                        target="_blank"
                        className="w-full py-2 px-3 rounded-xl bg-[#174C48] hover:bg-[#113936] text-white font-bold inline-flex items-center justify-center gap-1.5"
                      >
                        <ExternalLink size={13} />
                        <span>Buka File di Galeri</span>
                      </Link>
                    )}

                    <div className="space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#5C6573] dark:text-[#9AA0A6]">
                        Daftar Penonton & Jumlah View ({selectedTopMedia.viewers.length})
                      </h3>
                      {selectedTopMedia.viewers.map((v) => (
                        <div
                          key={v.key}
                          className="p-3 rounded-xl bg-[#FAF7F0] dark:bg-[#282A2E] flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="font-bold flex items-center gap-1.5 flex-wrap">
                              <span>{v.name}</span>
                              {v.flushedFromGuest && (
                                <span className="px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-500/20 text-violet-800 dark:text-violet-300 text-[9.5px] font-bold">
                                  Flushed
                                </span>
                              )}
                            </div>
                            <div className="text-[10.5px] text-[#5C6573] dark:text-[#9AA0A6] truncate">
                              {v.email ? `${v.email} · ` : ''}
                              <span className="font-mono">{v.ipAddress}</span>
                            </div>
                            <div className="text-[10px] text-[#5C6573] dark:text-[#9AA0A6]">
                              {v.deviceSummary} · {formatDateTime(v.lastSeenAt, isId)}
                            </div>
                          </div>
                          <div className="flex flex-wrap justify-end gap-1 shrink-0">
                            <span className="px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-500/20 text-blue-800 dark:text-blue-300 font-bold text-[10.5px]">
                              {v.viewCount}× lihat
                            </span>
                            {v.downloadCount > 0 && (
                              <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 font-bold text-[10.5px]">
                                {v.downloadCount}× unduh
                              </span>
                            )}
                            {v.zoomCount > 0 && (
                              <span className="px-2 py-0.5 rounded bg-violet-100 dark:bg-violet-500/20 text-violet-800 dark:text-violet-300 font-bold text-[10.5px]">
                                {v.zoomCount}× zoom
                              </span>
                            )}
                            {v.videoPlayCount > 0 && (
                              <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 font-bold text-[10.5px]">
                                {v.videoPlayCount}× play
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </aside>
              </div>
            )}

            {/* DRAWER 4: PHOTOBOOTH SESSION DETAIL */}
            {selectedBoothSession && (
              <div
                className="fixed inset-0 z-50 bg-black/55 backdrop-blur-xs flex justify-end"
                onClick={() => setSelectedBoothSession(null)}
              >
                <aside
                  onClick={(e) => e.stopPropagation()}
                  className="w-full max-w-xl bg-white dark:bg-[#1E1F22] text-[#1E2D4D] dark:text-[#E3E3E3] h-full overflow-y-auto shadow-2xl flex flex-col"
                >
                  <div className="sticky top-0 z-10 bg-white/95 dark:bg-[#1E1F22]/95 backdrop-blur-md border-b border-[#2B2B2B]/10 dark:border-white/10 p-4 sm:p-5 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <div className="flex items-center gap-2 flex-wrap">
                        <span className="px-2 py-0.5 rounded-md bg-[#D12730] text-white font-mono text-xs font-extrabold">
                          #{selectedBoothSession.shortCode}
                        </span>
                        <h2 className="font-display text-base font-extrabold truncate">
                          {selectedBoothSession.style} · {selectedBoothSession.layout}
                        </h2>
                      </div>
                      <p className="text-xs text-[#5C6573] dark:text-[#9AA0A6] mt-0.5">
                        {selectedBoothSession.eventTitle || selectedBoothSession.eventSlug || 'Photobooth'} ·{' '}
                        {selectedBoothSession.views}× view · {selectedBoothSession.downloads}× unduh HD · {selectedBoothSession.studioEdits}× edit studio
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedBoothSession(null)}
                      aria-label={isId ? 'Tutup detail sesi' : 'Close session detail'}
                      className="w-9 h-9 rounded-full hover:bg-[#FAF7F0] dark:hover:bg-white/10 flex items-center justify-center cursor-pointer"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div className="p-4 sm:p-5 space-y-4 flex-1 text-xs">
                    {selectedBoothSession.eventSlug && (
                      <Link
                        href={`/events/${encodeURIComponent(selectedBoothSession.eventSlug)}?tab=photobooth&booth=${encodeURIComponent(selectedBoothSession.sessionKey)}`}
                        target="_blank"
                        className="w-full py-2.5 px-3 rounded-xl bg-[#D12730] hover:bg-[#B81F28] text-white font-bold inline-flex items-center justify-center gap-1.5"
                      >
                        <ExternalLink size={13} />
                        <span>{isId ? 'Buka Sesi di Tab Photobooth' : 'Open Session in Photobooth Tab'}</span>
                      </Link>
                    )}

                    <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                      {[
                        [isId ? 'View' : 'Views', selectedBoothSession.views],
                        [isId ? 'Buka QR' : 'Unlocks', selectedBoothSession.qrUnlocks],
                        [isId ? 'Unduh HD' : 'HD', selectedBoothSession.downloads],
                        ['ZIP', selectedBoothSession.zipDownloads],
                        [isId ? 'Play' : 'Play', selectedBoothSession.videoPlays],
                        [isId ? 'Studio' : 'Edits', selectedBoothSession.studioEdits],
                      ].map(([k, val]) => (
                        <div key={String(k)} className="p-2.5 rounded-xl bg-[#FAF7F0] dark:bg-[#282A2E] text-center">
                          <div className="font-extrabold text-base">{val}</div>
                          <div className="text-[10px] text-[#5C6573] dark:text-[#9AA0A6]">{k}</div>
                        </div>
                      ))}
                    </div>

                    <div className="space-y-2">
                      <h3 className="text-xs font-bold uppercase tracking-wider text-[#5C6573] dark:text-[#9AA0A6]">
                        {isId ? `Penonton Akun & IP Sesi Ini (${selectedBoothSession.viewers.length})` : `Session Viewers (${selectedBoothSession.viewers.length})`}
                      </h3>
                      {selectedBoothSession.viewers.map((v) => (
                        <div
                          key={v.key}
                          className="p-3 rounded-xl bg-[#FAF7F0] dark:bg-[#282A2E] flex items-center justify-between gap-3"
                        >
                          <div className="min-w-0">
                            <div className="font-bold flex items-center gap-1.5 flex-wrap">
                              <span>{v.name}</span>
                              {v.flushedFromGuest && (
                                <span className="px-1.5 py-0.5 rounded bg-violet-100 dark:bg-violet-500/20 text-violet-800 dark:text-violet-300 text-[9.5px] font-bold">
                                  Flushed
                                </span>
                              )}
                            </div>
                            <div className="text-[10.5px] text-[#5C6573] dark:text-[#9AA0A6] truncate">
                              {v.email ? `${v.email} · ` : ''}
                              {v.nim ? `NIM ${v.nim} · ` : ''}
                              <span className="font-mono">{v.ipAddress}</span>
                            </div>
                            <div className="text-[10px] text-[#5C6573] dark:text-[#9AA0A6]">
                              {v.deviceSummary} · {formatDateTime(v.lastSeenAt, isId)}
                            </div>
                          </div>
                          <div className="flex flex-wrap justify-end gap-1 shrink-0">
                            {v.viewCount > 0 && (
                              <span className="px-2 py-0.5 rounded bg-blue-100 dark:bg-blue-500/20 text-blue-800 dark:text-blue-300 font-bold text-[10.5px]">
                                {v.viewCount}× lihat
                              </span>
                            )}
                            {v.unlockCount > 0 && (
                              <span className="px-2 py-0.5 rounded bg-red-100 dark:bg-red-500/20 text-red-800 dark:text-red-300 font-bold text-[10.5px]">
                                {v.unlockCount}× QR
                              </span>
                            )}
                            {v.downloadCount > 0 && (
                              <span className="px-2 py-0.5 rounded bg-emerald-100 dark:bg-emerald-500/20 text-emerald-800 dark:text-emerald-300 font-bold text-[10.5px]">
                                {v.downloadCount}× unduh
                              </span>
                            )}
                            {v.videoPlayCount > 0 && (
                              <span className="px-2 py-0.5 rounded bg-amber-100 dark:bg-amber-500/20 text-amber-800 dark:text-amber-300 font-bold text-[10.5px]">
                                {v.videoPlayCount}× play
                              </span>
                            )}
                            {v.editCount > 0 && (
                              <span className="px-2 py-0.5 rounded bg-purple-100 dark:bg-purple-500/20 text-purple-800 dark:text-purple-300 font-bold text-[10.5px]">
                                {v.editCount}× studio
                              </span>
                            )}
                            {v.shareCount > 0 && (
                              <span className="px-2 py-0.5 rounded bg-fuchsia-100 dark:bg-fuchsia-500/20 text-fuchsia-800 dark:text-fuchsia-300 font-bold text-[10.5px]">
                                {v.shareCount}× bagikan
                              </span>
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                </aside>
              </div>
            )}
          </div>
        );
      }}
    </AdminPortalShell>
  );
}
