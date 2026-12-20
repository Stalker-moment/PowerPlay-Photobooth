'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import {
  AlertCircle,
  AlertTriangle,
  ArrowUpRight,
  CheckCircle2,
  Cpu,
  Film,
  FolderSearch,
  FolderTree,
  HardDrive,
  Image as ImageIcon,
  MemoryStick,
  RefreshCw,
  ShieldCheck,
  Sparkles,
  StopCircle,
  XCircle,
} from 'lucide-react';
import {
  cancelDriveImportJob,
  DriveImportJob,
  EventItem,
  GDriveStatusSummary,
  getDriveImportJob,
  getDriveImportJobs,
  getGDriveStatus,
  getSystemResources,
  startDriveFolderImport,
  SystemResourcesResponse,
} from '../../lib/api';

interface DriveFolderImportCardProps {
  /** Pre-selected event slug (e.g. synced from Organizer Upload tab). */
  eventSlug?: string;
  /** Optional list of events to let user pick when used standalone (e.g. /portal/settings). */
  events?: EventItem[];
  /** Optional externally-managed Google Drive status summary. */
  gdriveStatus?: GDriveStatusSummary | null;
  isId?: boolean;
  onJumpToQueue?: () => void;
  onImportCompleted?: (job: DriveImportJob) => void;
}

const ACTIVE_JOB_STATUSES = new Set([
  'QUEUED',
  'DISCOVERING',
  'IMPORTING_PHOTOS',
  'IMPORTING_VIDEOS',
]);

export default function DriveFolderImportCard({
  eventSlug: controlledEventSlug,
  events,
  gdriveStatus: externalDriveStatus,
  isId = true,
  onJumpToQueue,
  onImportCompleted,
}: DriveFolderImportCardProps) {
  const [internalEventSlug, setInternalEventSlug] = useState(
    controlledEventSlug || events?.[0]?.slug || ''
  );
  const effectiveEventSlug = controlledEventSlug || internalEventSlug;

  const [folderUrl, setFolderUrl] = useState('');
  const [includeSubfolders, setIncludeSubfolders] = useState(true);
  const [includeVideos, setIncludeVideos] = useState(true);
  const [enableVideoAiScan, setEnableVideoAiScan] = useState(false);
  const [maxVideoScanMb, setMaxVideoScanMb] = useState(350);

  const [driveStatus, setDriveStatus] = useState<GDriveStatusSummary | null>(
    externalDriveStatus ?? null
  );
  const [sysRes, setSysRes] = useState<SystemResourcesResponse | null>(null);
  const [activeJob, setActiveJob] = useState<DriveImportJob | null>(null);
  const [recentJobs, setRecentJobs] = useState<DriveImportJob[]>([]);
  const [starting, setStarting] = useState(false);
  const [cancelling, setCancelling] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const notifiedDoneRef = useRef<string | null>(null);

  useEffect(() => {
    if (externalDriveStatus !== undefined) {
      setDriveStatus(externalDriveStatus);
      if (externalDriveStatus?.videoAiGuard?.maxVideoFileMb) {
        setMaxVideoScanMb(externalDriveStatus.videoAiGuard.maxVideoFileMb);
      }
      if (externalDriveStatus?.rootFolderUrl) {
        setFolderUrl((prev) => prev || externalDriveStatus.rootFolderUrl || '');
      }
    }
  }, [externalDriveStatus]);

  useEffect(() => {
    if (!controlledEventSlug && events && events.length > 0 && !internalEventSlug) {
      setInternalEventSlug(events[0].slug);
    }
  }, [controlledEventSlug, events, internalEventSlug]);

  const loadSnapshot = useCallback(async () => {
    try {
      const [resData, jobsData, gd] = await Promise.all([
        getSystemResources().catch(() => null),
        getDriveImportJobs(effectiveEventSlug || undefined).catch(() => null),
        externalDriveStatus === undefined ? getGDriveStatus().catch(() => null) : Promise.resolve(null),
      ]);
      if (resData) setSysRes(resData);
      if (gd) {
        setDriveStatus(gd);
        if (gd.videoAiGuard?.maxVideoFileMb) {
          setMaxVideoScanMb((prev) => prev || gd.videoAiGuard!.maxVideoFileMb);
        }
        if (gd.rootFolderUrl) {
          setFolderUrl((prev) => prev || gd.rootFolderUrl || '');
        }
      }
      if (jobsData?.jobs) {
        setRecentJobs(jobsData.jobs.slice(0, 5));
        const running = jobsData.jobs.find((j) => ACTIVE_JOB_STATUSES.has(j.status));
        if (running) {
          setActiveJob(running);
        } else if (jobsData.jobs[0] && !activeJob) {
          setActiveJob(jobsData.jobs[0]);
        }
      }
    } catch {
      // non-fatal background telemetry refresh
    }
  }, [effectiveEventSlug, externalDriveStatus, activeJob]);

  useEffect(() => {
    void loadSnapshot();
  }, [effectiveEventSlug]);

  // Poll faster (2s) while a scan job is active, slower (8s) while idle for live CPU/RAM/Disk monitor
  const isJobRunning = Boolean(activeJob && ACTIVE_JOB_STATUSES.has(activeJob.status));
  useEffect(() => {
    const intervalMs = isJobRunning ? 2000 : 8000;
    const timer = window.setInterval(async () => {
      try {
        const resData = await getSystemResources().catch(() => null);
        if (resData) setSysRes(resData);
        if (activeJob && ACTIVE_JOB_STATUSES.has(activeJob.status)) {
          const detail = await getDriveImportJob(activeJob.id).catch(() => null);
          if (detail?.job) {
            setActiveJob(detail.job);
            if (!ACTIVE_JOB_STATUSES.has(detail.job.status) && notifiedDoneRef.current !== detail.job.id) {
              notifiedDoneRef.current = detail.job.id;
              onImportCompleted?.(detail.job);
            }
          }
        }
      } catch {
        // ignore transient poll error
      }
    }, intervalMs);
    return () => window.clearInterval(timer);
  }, [isJobRunning, activeJob, onImportCompleted]);

  const canScan = Boolean(driveStatus?.canScanDrive || driveStatus?.configured);

  const handleStartScan = async () => {
    setErrorMsg(null);
    if (!effectiveEventSlug) {
      setErrorMsg(isId ? 'Pilih acara tujuan terlebih dahulu.' : 'Please choose a target event first.');
      return;
    }
    if (!folderUrl.trim()) {
      setErrorMsg(
        isId
          ? 'Tempel link folder Google Drive terlebih dahulu.'
          : 'Please paste a Google Drive folder URL first.'
      );
      return;
    }

    setStarting(true);
    try {
      const res = await startDriveFolderImport({
        eventSlug: effectiveEventSlug,
        folderUrl: folderUrl.trim(),
        includeSubfolders,
        includeVideos,
        enableVideoAiScan: includeVideos && enableVideoAiScan,
        maxVideoScanMb,
      });
      notifiedDoneRef.current = null;
      setActiveJob(res.job);
      setRecentJobs((prev) => [res.job, ...prev.filter((j) => j.id !== res.job.id)].slice(0, 5));
    } catch (err: any) {
      setErrorMsg(err?.message || (isId ? 'Gagal memulai pemindaian Google Drive.' : 'Failed to start Drive scan.'));
    } finally {
      setStarting(false);
    }
  };

  const handleCancel = async () => {
    if (!activeJob) return;
    setCancelling(true);
    try {
      const res = await cancelDriveImportJob(activeJob.id);
      setActiveJob(res.job);
    } catch (err: any) {
      setErrorMsg(err?.message || 'Gagal membatalkan job.');
    } finally {
      setCancelling(false);
    }
  };

  const r = sysRes?.resources;
  const q = sysRes?.aiQueue;
  const guardSeverity = r?.guard.severity || 'HEALTHY';

  const barColor = (pct: number, limit: number) => {
    if (pct >= limit) return 'bg-rose-600';
    if (pct >= limit - 12) return 'bg-amber-500';
    return 'bg-emerald-600';
  };

  return (
    <section
      id="gdrive-import"
      className="bg-white rounded-2xl border border-[#2B2B2B]/12 p-5 sm:p-6 shadow-sm space-y-4"
    >
      {/* Header */}
      <div className="flex flex-wrap items-start justify-between gap-3 pb-3 border-b border-[#2B2B2B]/10">
        <div className="flex items-start gap-2.5">
          <div className="w-10 h-10 rounded-xl bg-[#174C48] text-[#FFF8DD] flex items-center justify-center shrink-0">
            <FolderSearch className="w-5 h-5" />
          </div>
          <div>
            <h3 className="font-display font-black text-[#1E2D4D] text-base leading-tight">
              {isId ? 'Scan & Import dari Folder Google Drive' : 'Scan & Import from Google Drive Folder'}
            </h3>
            <p className="text-[11.5px] font-semibold text-[#5C6573] mt-0.5 leading-relaxed">
              {isId
                ? 'Tempel 1 link folder induk (termasuk subfolder kamera & video bertingkat). Foto diutamakan lebih dulu (hanya preview ringan + link presisi Drive HD).'
                : 'Paste 1 root folder link (scans nested camera/media subfolders). Photos are prioritized first with lightweight previews & direct Drive HD links.'}
            </p>
          </div>
        </div>
        <span
          className={`px-2.5 py-1 rounded-full text-[10px] font-black uppercase border shrink-0 ${
            canScan
              ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
              : 'bg-amber-50 text-amber-800 border-amber-300'
          }`}
        >
          {driveStatus?.readAuthMode === 'oauth2'
            ? 'Drive OAuth2'
            : driveStatus?.readAuthMode === 'service_account'
            ? 'Service Account'
            : driveStatus?.readAuthMode === 'api_key'
            ? 'Drive API Key'
            : isId
            ? 'Belum Diatur'
            : 'Not Configured'}
        </span>
      </div>

      {/* Live Server Resource Security Monitor (Storage, CPU, RAM) */}
      {r && (
        <div
          className={`rounded-xl border p-3.5 space-y-2.5 ${
            guardSeverity === 'BLOCKED'
              ? 'bg-rose-50/70 border-rose-300'
              : guardSeverity === 'CAUTION'
              ? 'bg-amber-50/70 border-amber-300'
              : 'bg-[#FAF7F0]/80 border-[#2B2B2B]/12'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5 text-[11px] font-black text-[#1E2D4D]">
              <ShieldCheck
                className={`w-4 h-4 ${
                  guardSeverity === 'BLOCKED'
                    ? 'text-rose-600'
                    : guardSeverity === 'CAUTION'
                    ? 'text-amber-600'
                    : 'text-emerald-700'
                }`}
              />
              <span>
                {isId ? 'Pemantauan Keamanan Resource Server (Realtime)' : 'Live Server Resource Guard'}
              </span>
            </div>
            <div className="flex items-center gap-2 flex-wrap">
              {q && (q.photosPending + q.photosProcessing > 0 || q.videosPending + q.videosProcessing > 0) && (
                <span className="px-2 py-0.5 rounded-full bg-indigo-50 border border-indigo-200 text-indigo-800 text-[10px] font-mono font-bold">
                  AI: {q.photosPending + q.photosProcessing} Foto · {q.videosPending + q.videosProcessing} Video
                </span>
              )}
              <span
                className={`px-2 py-0.5 rounded-full text-[10px] font-black uppercase ${
                  r.guard.safeForVideoAi
                    ? 'bg-emerald-100 text-emerald-900'
                    : guardSeverity === 'BLOCKED'
                    ? 'bg-rose-100 text-rose-900'
                    : 'bg-amber-100 text-amber-900'
                }`}
              >
                {r.guard.safeForVideoAi
                  ? isId
                    ? 'Aman untuk AI Video'
                    : 'Safe for Video AI'
                  : isId
                  ? 'Video AI Ditahan Guard'
                  : 'Video AI Guarded'}
              </span>
            </div>
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5">
            {/* Disk */}
            <div className="p-2.5 rounded-lg bg-white border border-[#2B2B2B]/10">
              <div className="flex items-center justify-between text-[10.5px] font-bold text-[#1E2D4D] mb-1">
                <span className="inline-flex items-center gap-1">
                  <HardDrive className="w-3.5 h-3.5 text-[#174C48]" />
                  <span>Storage Sisa</span>
                </span>
                <span className="font-mono">
                  {r.disk.freeGb.toFixed(1)} GB / {r.disk.totalGb.toFixed(0)} GB
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-gray-200 overflow-hidden">
                <div
                  className={`h-full transition-all ${
                    r.disk.freeGb < r.thresholds.minDiskFreeGb
                      ? 'bg-rose-600'
                      : r.disk.freeGb < r.thresholds.minDiskFreeGb + 3
                      ? 'bg-amber-500'
                      : 'bg-emerald-600'
                  }`}
                  style={{ width: `${Math.min(100, r.disk.usedPercent)}%` }}
                />
              </div>
              <div className="text-[9.5px] text-[#5C6573] mt-1">
                Terpakai {r.disk.usedPercent}% · Batas aman ≥ {r.thresholds.minDiskFreeGb} GB
              </div>
            </div>

            {/* CPU */}
            <div className="p-2.5 rounded-lg bg-white border border-[#2B2B2B]/10">
              <div className="flex items-center justify-between text-[10.5px] font-bold text-[#1E2D4D] mb-1">
                <span className="inline-flex items-center gap-1">
                  <Cpu className="w-3.5 h-3.5 text-[#425D9A]" />
                  <span>CPU ({r.cpu.cores} core)</span>
                </span>
                <span className="font-mono">{r.cpu.usagePercent}%</span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-gray-200 overflow-hidden">
                <div
                  className={`h-full transition-all ${barColor(r.cpu.usagePercent, r.thresholds.maxCpuPercent)}`}
                  style={{ width: `${Math.min(100, r.cpu.usagePercent)}%` }}
                />
              </div>
              <div className="text-[9.5px] text-[#5C6573] mt-1">
                Load 1m: {r.cpu.loadAvg1m} · Batas aman &lt; {r.thresholds.maxCpuPercent}%
              </div>
            </div>

            {/* RAM */}
            <div className="p-2.5 rounded-lg bg-white border border-[#2B2B2B]/10">
              <div className="flex items-center justify-between text-[10.5px] font-bold text-[#1E2D4D] mb-1">
                <span className="inline-flex items-center gap-1">
                  <MemoryStick className="w-3.5 h-3.5 text-[#84254F]" />
                  <span>RAM Tersedia</span>
                </span>
                <span className="font-mono">
                  {(r.ram.availableMb / 1024).toFixed(1)} GB ({r.ram.usedPercent}%)
                </span>
              </div>
              <div className="h-1.5 w-full rounded-full bg-gray-200 overflow-hidden">
                <div
                  className={`h-full transition-all ${barColor(r.ram.usedPercent, r.thresholds.maxRamPercent)}`}
                  style={{ width: `${Math.min(100, r.ram.usedPercent)}%` }}
                />
              </div>
              <div className="text-[9.5px] text-[#5C6573] mt-1">
                Min bebas ≥ {r.thresholds.minRamFreeMb} MB · Max &lt; {r.thresholds.maxRamPercent}%
              </div>
            </div>
          </div>

          {r.guard.reasons.length > 0 && (
            <div className="flex items-start gap-1.5 text-[11px] font-bold text-rose-800 pt-0.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{r.guard.reasons.join(' · ')}</span>
            </div>
          )}
        </div>
      )}

      {/* Credential Warning if unconfigured */}
      {driveStatus && !canScan && (
        <div className="p-3.5 rounded-xl bg-amber-50 border border-amber-300 flex flex-wrap items-center justify-between gap-2 text-xs">
          <div className="flex items-start gap-2 text-amber-950 font-semibold">
            <AlertCircle className="w-4 h-4 text-amber-700 shrink-0 mt-0.5" />
            <span>
              {isId
                ? 'Tambahkan Google Drive API Key (bebas beda akun) atau hubungkan OAuth2 terlebih dahulu sebelum memindai folder.'
                : 'Add a Google Drive API Key or connect OAuth2 first before scanning folders.'}
            </span>
          </div>
          <Link
            href="/portal/settings#gdrive"
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-[#84254F] text-white text-[11px] font-black hover:bg-[#6E1D41]"
          >
            <span>Atur API Key / Drive</span>
            <ArrowUpRight className="w-3 h-3" />
          </Link>
        </div>
      )}

      {/* Scan Form */}
      <div className="space-y-3.5">
        {!controlledEventSlug && events && events.length > 0 && (
          <div>
            <label className="block text-[11px] font-black text-[#1E2D4D] mb-1">
              {isId ? 'Acara Tujuan' : 'Target Event'}
            </label>
            <select
              value={internalEventSlug}
              onChange={(e) => setInternalEventSlug(e.target.value)}
              className="w-full px-3 py-2 rounded-xl border border-[#2B2B2B]/14 bg-white text-xs font-bold text-[#1E2D4D]"
            >
              {events.map((ev) => (
                <option key={ev.id} value={ev.slug}>
                  {ev.title} ({ev.slug})
                </option>
              ))}
            </select>
          </div>
        )}

        <div>
          <label className="block text-[11px] font-black text-[#1E2D4D] mb-1">
            {isId ? 'Link Folder Induk Google Drive (atau File Tunggal)' : 'Google Drive Root Folder Link (or Single File)'}
          </label>
          <input
            type="text"
            value={folderUrl}
            onChange={(e) => setFolderUrl(e.target.value)}
            disabled={isJobRunning || starting}
            placeholder="https://drive.google.com/drive/folders/1AbCdEf..."
            className="w-full px-3.5 py-2.5 rounded-xl border border-[#2B2B2B]/18 bg-[#FAF7F0]/50 text-xs font-mono text-[#1E2D4D] focus:outline-none focus:border-[#84254F] disabled:opacity-60"
          />
          <p className="text-[10.5px] text-[#5C6573] mt-1">
            {isId
              ? 'Struktur bertingkat seperti Photo PP / Kamera A / Foto & Video otomatis terindeks. Klik Scan Ulang kapan saja tanpa takut duplikat.'
              : 'Nested camera/media subfolders are indexed automatically. Re-scan anytime without duplicates.'}
          </p>
        </div>

        {/* Options Grid */}
        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
          <button
            type="button"
            disabled={isJobRunning}
            onClick={() => setIncludeSubfolders((v) => !v)}
            className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-60 ${
              includeSubfolders
                ? 'bg-emerald-50/70 border-emerald-400 text-emerald-950'
                : 'bg-[#FAF7F0] border-[#2B2B2B]/15 text-[#5C6573]'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-black">
              <FolderTree className="w-3.5 h-3.5" />
              <span>Subfolder: {includeSubfolders ? 'AKTIF' : 'OFF'}</span>
            </div>
            <div className="text-[10px] opacity-80 mt-0.5">Telusuri Kamera A, B, C dst. hingga 10 level</div>
          </button>

          <button
            type="button"
            disabled={isJobRunning}
            onClick={() => setIncludeVideos((v) => !v)}
            className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-60 ${
              includeVideos
                ? 'bg-emerald-50/70 border-emerald-400 text-emerald-950'
                : 'bg-[#FAF7F0] border-[#2B2B2B]/15 text-[#5C6573]'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-black">
              <Film className="w-3.5 h-3.5" />
              <span>Sertakan Video: {includeVideos ? 'YA' : 'FOTO SAJA'}</span>
            </div>
            <div className="text-[10px] opacity-80 mt-0.5">Putar lewat Drive HD Embed · unduh presisi</div>
          </button>

          <button
            type="button"
            disabled={isJobRunning || !includeVideos}
            onClick={() => setEnableVideoAiScan((v) => !v)}
            className={`p-2.5 rounded-xl border text-left transition-colors cursor-pointer disabled:opacity-45 ${
              includeVideos && enableVideoAiScan
                ? 'bg-amber-50 border-amber-400 text-amber-950'
                : 'bg-[#FAF7F0] border-[#2B2B2B]/15 text-[#5C6573]'
            }`}
          >
            <div className="flex items-center gap-1.5 text-[11px] font-black">
              <Sparkles className="w-3.5 h-3.5" />
              <span>AI Scan Video: {includeVideos && enableVideoAiScan ? 'AKTIF' : 'OFF'}</span>
            </div>
            <div className="text-[10px] opacity-80 mt-0.5">
              {includeVideos && enableVideoAiScan
                ? 'Jalan SETELAH semua foto + Guard Disk/CPU/RAM'
                : 'Hemat resource · AI fokus ke semua Foto'}
            </div>
          </button>
        </div>

        {/* Extra Video AI Guard Notice & Size Cap when enabled */}
        {includeVideos && enableVideoAiScan && (
          <div className="p-3 rounded-xl bg-amber-50/80 border border-amber-300 flex flex-wrap items-center justify-between gap-3 text-[11px] text-amber-950">
            <div className="space-y-0.5 flex-1 min-w-[220px]">
              <div className="font-black flex items-center gap-1.5">
                <ShieldCheck className="w-3.5 h-3.5 text-amber-700" />
                <span>Proteksi AI Scan Video Aktif</span>
              </div>
              <p className="text-[10.5px] leading-relaxed">
                Semua <strong>Foto</strong> diproses lebih dulu (Prioritas 1). Video diproses <strong>1 per 1</strong> dengan pemantauan live Storage, CPU &amp; RAM, lalu file sementara langsung dihapus agar disk VPS tetap lega.
              </p>
            </div>
            <label className="flex items-center gap-1.5 shrink-0 font-bold">
              <span>Maks. Video (MB):</span>
              <input
                type="number"
                min={25}
                max={2048}
                step={25}
                disabled={isJobRunning}
                value={maxVideoScanMb}
                onChange={(e) => setMaxVideoScanMb(Number(e.target.value) || 350)}
                className="w-20 px-2 py-1 rounded-lg border border-amber-400 bg-white font-mono text-xs text-[#1E2D4D]"
              />
            </label>
          </div>
        )}

        {errorMsg && (
          <div className="p-3 rounded-xl bg-rose-50 border border-rose-300 text-rose-900 text-xs font-bold flex items-start gap-2">
            <XCircle className="w-4 h-4 text-rose-600 shrink-0 mt-0.5" />
            <span>{errorMsg}</span>
          </div>
        )}

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => void handleStartScan()}
            disabled={starting || isJobRunning || !canScan || !effectiveEventSlug || !folderUrl.trim()}
            className="flex-1 min-w-[220px] py-3 px-5 rounded-xl bg-[#174C48] hover:bg-[#113936] disabled:bg-[#E7DCC5] disabled:text-[#7A6D5A] text-white font-black text-xs sm:text-sm shadow-[3px_4px_0_#0E3332] disabled:shadow-none flex items-center justify-center gap-2 cursor-pointer disabled:cursor-not-allowed transition-all"
          >
            {starting || isJobRunning ? (
              <RefreshCw className="w-4 h-4 animate-spin" />
            ) : (
              <FolderSearch className="w-4 h-4" />
            )}
            <span>
              {starting
                ? 'Memulai Pemindaian…'
                : isJobRunning
                ? 'Pemindaian & Import Sedang Berjalan…'
                : 'Scan & Import Folder Google Drive'}
            </span>
          </button>

          {isJobRunning && (
            <button
              type="button"
              onClick={() => void handleCancel()}
              disabled={cancelling}
              className="py-3 px-4 rounded-xl bg-rose-600 hover:bg-rose-700 text-white font-black text-xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <StopCircle className="w-4 h-4" />
              <span>{cancelling ? 'Membatalkan…' : 'Batalkan'}</span>
            </button>
          )}
        </div>
      </div>

      {/* Active / Latest Job Progress Panel */}
      {activeJob && (
        <div className="rounded-xl border border-[#2B2B2B]/14 bg-[#FAF7F0]/75 p-4 space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 min-w-0">
              {ACTIVE_JOB_STATUSES.has(activeJob.status) ? (
                <RefreshCw className="w-4 h-4 text-[#174C48] animate-spin shrink-0" />
              ) : activeJob.status === 'COMPLETED' ? (
                <CheckCircle2 className="w-4 h-4 text-emerald-700 shrink-0" />
              ) : (
                <AlertCircle className="w-4 h-4 text-rose-600 shrink-0" />
              )}
              <div className="min-w-0">
                <div className="text-xs font-black text-[#1E2D4D] truncate">
                  {activeJob.rootName ? `Folder: ${activeJob.rootName}` : activeJob.rootId}
                </div>
                <div className="text-[11px] font-semibold text-[#5C6573]">{activeJob.phaseLabel}</div>
              </div>
            </div>
            <span className="px-2.5 py-0.5 rounded-full bg-white border border-[#2B2B2B]/14 text-[10px] font-mono font-bold text-[#1E2D4D]">
              {activeJob.status}
            </span>
          </div>

          {activeJob.progress.currentFolder && ACTIVE_JOB_STATUSES.has(activeJob.status) && (
            <div className="text-[10.5px] font-mono text-[#174C48] bg-white px-2.5 py-1.5 rounded-lg border border-[#174C48]/15 truncate">
              Memproses: {activeJob.progress.currentFolder}
            </div>
          )}

          {/* Counters */}
          <div className="grid grid-cols-2 sm:grid-cols-5 gap-2 text-center">
            <div className="p-2 rounded-lg bg-white border border-[#2B2B2B]/10">
              <div className="text-[9.5px] font-bold text-[#5C6573] uppercase">Subfolder</div>
              <div className="text-base font-black text-[#1E2D4D]">{activeJob.progress.foldersScanned}</div>
            </div>
            <div className="p-2 rounded-lg bg-emerald-50/70 border border-emerald-200">
              <div className="text-[9.5px] font-bold text-emerald-800 uppercase inline-flex items-center gap-1 justify-center">
                <ImageIcon className="w-3 h-3" /> Foto (P1)
              </div>
              <div className="text-base font-black text-emerald-800">
                {activeJob.progress.importedPhotos}
                <span className="text-[10px] font-semibold text-emerald-700/80">
                  /{activeJob.progress.discoveredPhotos}
                </span>
              </div>
            </div>
            <div className="p-2 rounded-lg bg-indigo-50/70 border border-indigo-200">
              <div className="text-[9.5px] font-bold text-indigo-800 uppercase inline-flex items-center gap-1 justify-center">
                <Film className="w-3 h-3" /> Video (P2)
              </div>
              <div className="text-base font-black text-indigo-800">
                {activeJob.progress.importedVideos}
                <span className="text-[10px] font-semibold text-indigo-700/80">
                  /{activeJob.progress.discoveredVideos}
                </span>
              </div>
            </div>
            <div className="p-2 rounded-lg bg-white border border-[#2B2B2B]/10">
              <div className="text-[9.5px] font-bold text-[#5C6573] uppercase">Duplikat Skip</div>
              <div className="text-base font-black text-amber-700">{activeJob.progress.skippedDuplicates}</div>
            </div>
            <div className="p-2 rounded-lg bg-white border border-[#2B2B2B]/10 col-span-2 sm:col-span-1">
              <div className="text-[9.5px] font-bold text-[#5C6573] uppercase">RAW/Lain Skip</div>
              <div className="text-base font-black text-[#5C6573]">{activeJob.progress.ignoredFiles}</div>
            </div>
          </div>

          {/* Subfolder Breakdown */}
          {activeJob.folderSummary.length > 0 && (
            <div className="space-y-1">
              <div className="text-[10px] font-black uppercase tracking-wider text-[#5C6573]">
                Ringkasan Subfolder Ditemukan ({activeJob.folderSummary.length})
              </div>
              <div className="flex flex-wrap gap-1.5 max-h-28 overflow-y-auto">
                {activeJob.folderSummary.map((f) => (
                  <span
                    key={f.path}
                    className="inline-flex items-center gap-1.5 px-2 py-1 rounded-lg bg-white border border-[#2B2B2B]/12 text-[10.5px] font-mono text-[#1E2D4D]"
                  >
                    <FolderTree className="w-3 h-3 text-[#174C48] shrink-0" />
                    <span className="max-w-[200px] truncate">{f.path}</span>
                    <span className="text-emerald-700 font-bold">{f.photos}F</span>
                    {f.videos > 0 && <span className="text-indigo-700 font-bold">{f.videos}V</span>}
                  </span>
                ))}
              </div>
            </div>
          )}

          {/* Video AI Guard summary */}
          {(activeJob.progress.videosQueuedForAi > 0 || activeJob.progress.videosAiSkippedByGuard > 0) && (
            <div className="text-[11px] font-semibold text-[#1E2D4D] bg-white px-3 py-2 rounded-lg border border-[#2B2B2B]/12">
              AI Video: <strong>{activeJob.progress.videosQueuedForAi}</strong> masuk antrean (diproses setelah semua Foto selesai)
              {activeJob.progress.videosAiSkippedByGuard > 0 && (
                <>
                  {' '}· <strong className="text-amber-700">{activeJob.progress.videosAiSkippedByGuard}</strong> dilewati guard ukuran (tetap bisa diputar &amp; unduh HD via Drive)
                </>
              )}
            </div>
          )}

          {activeJob.error && (
            <div className="p-2.5 rounded-lg bg-rose-50 border border-rose-200 text-xs font-bold text-rose-800">
              {activeJob.error}
            </div>
          )}

          {activeJob.warnings.length > 0 && (
            <details className="text-[11px] text-amber-900 bg-amber-50/70 border border-amber-200 rounded-lg px-3 py-2">
              <summary className="font-bold cursor-pointer">
                Catatan / Peringatan ({activeJob.warnings.length})
              </summary>
              <ul className="list-disc list-inside mt-1.5 space-y-0.5 font-mono text-[10px]">
                {activeJob.warnings.map((w, i) => (
                  <li key={i}>{w}</li>
                ))}
              </ul>
            </details>
          )}

          {onJumpToQueue && (activeJob.progress.importedPhotos > 0 || activeJob.progress.importedVideos > 0) && (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={onJumpToQueue}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-[#425D9A] hover:bg-[#334A7E] text-white text-[11px] font-black cursor-pointer"
              >
                <span>Pantau Antrean AI Face Match</span>
                <ArrowUpRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}

      {/* Recent jobs switcher if multiple */}
      {recentJobs.length > 1 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-1 text-[10.5px]">
          <span className="font-bold text-[#5C6573]">Riwayat Scan:</span>
          {recentJobs.map((j) => (
            <button
              key={j.id}
              type="button"
              onClick={() => setActiveJob(j)}
              className={`px-2 py-0.5 rounded-md border font-mono cursor-pointer ${
                activeJob?.id === j.id
                  ? 'bg-[#174C48] text-white border-[#174C48]'
                  : 'bg-white text-[#1E2D4D] border-[#2B2B2B]/15 hover:bg-gray-50'
              }`}
            >
              {j.rootName || j.rootId.slice(0, 8)} ({j.progress.importedPhotos}F/{j.progress.importedVideos}V)
            </button>
          ))}
        </div>
      )}
    </section>
  );
}
