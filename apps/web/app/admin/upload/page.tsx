'use client';

import { useLanguage } from '../../../components/LanguageProvider';

import React, { useState, useEffect, useRef } from 'react';
import Link from 'next/link';
import {
  UploadCloud, Film, Image as ImageIcon, CheckCircle2, Clock,
  RefreshCw, AlertCircle, Trash2, ArrowLeft, BarChart3, Database, Zap
} from 'lucide-react';
import Navbar from '../../../components/Navbar';
import UserAuthModal from '../../../components/UserAuthModal';
import CamBoothModal from '../../../components/CamBoothModal';
import { useConfirmation } from '../../../components/ConfirmationDialog';
import {
  User, MediaItem, StatsResponse, getStats,
  getAllMedia, deleteMedia, API_BASE, getAuthToken
} from '../../../lib/api';

interface FileUploadState {
  id: string;
  file: File;
  progress: number;
  status: 'QUEUED' | 'UPLOADING' | 'DONE' | 'ERROR';
  error?: string;
}

export default function AdminUploadPage() {
  const { t, language } = useLanguage();
  const { confirm: confirmModal, alert: alertModal } = useConfirmation();
  const [user, setUser] = useState<User | null>(null);
  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isSelfieOpen, setIsSelfieOpen] = useState(false);

  const [filesQueue, setFilesQueue] = useState<FileUploadState[]>([]);
  const [isUploading, setIsUploading] = useState(false);
  const [stats, setStats] = useState<StatsResponse | null>(null);
  const [recentMedia, setRecentMedia] = useState<MediaItem[]>([]);
  const [dragActive, setDragActive] = useState(false);

  const fileInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const saved = localStorage.getItem('event_user');
    if (saved) {
      try {
        setUser(JSON.parse(saved));
      } catch (e) {}
    }
  }, []);

  useEffect(() => {
    fetchStatsAndRecent();
    const interval = setInterval(fetchStatsAndRecent, 3000);
    return () => clearInterval(interval);
  }, []);

  const fetchStatsAndRecent = async () => {
    try {
      const [s, m] = await Promise.all([getStats(), getAllMedia(1, 25)]);
      setStats(s);
      setRecentMedia(m.items);
    } catch (e) {
      console.warn('Admin stats notice:', e);
    }
  };

  const handleDrag = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(e.type === 'dragenter' || e.type === 'dragover');
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setDragActive(false);
    if (e.dataTransfer.files?.length > 0) {
      addFilesToQueue(Array.from(e.dataTransfer.files));
    }
  };

  const handleFileSelect = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files?.length) addFilesToQueue(Array.from(e.target.files));
  };

  const addFilesToQueue = (files: File[]) => {
    const newItems: FileUploadState[] = files.map((file) => ({
      id: `${Date.now()}-${Math.random().toString(36).substr(2, 9)}`,
      file,
      progress: 0,
      status: 'QUEUED',
    }));
    setFilesQueue((prev) => [...prev, ...newItems]);
  };

  const uploadSingleFile = (item: FileUploadState): Promise<void> =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      const formData = new FormData();
      formData.append('file', item.file);

      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable) {
          const pct = Math.round((e.loaded / e.total) * 100);
          setFilesQueue((prev) =>
            prev.map((f) => (f.id === item.id ? { ...f, progress: pct } : f))
          );
        }
      };

      xhr.onload = () => {
        if (xhr.status >= 200 && xhr.status < 300) {
          setFilesQueue((prev) =>
            prev.map((f) =>
              f.id === item.id ? { ...f, status: 'DONE', progress: 100 } : f
            )
          );
          resolve();
        } else {
          setFilesQueue((prev) =>
            prev.map((f) =>
              f.id === item.id ? { ...f, status: 'ERROR', error: 'Upload failed' } : f
            )
          );
          reject(new Error('Upload failed'));
        }
      };

      xhr.onerror = () => {
        setFilesQueue((prev) =>
          prev.map((f) =>
            f.id === item.id ? { ...f, status: 'ERROR', error: 'Network error' } : f
          )
        );
        reject(new Error('Network error'));
      };

      xhr.open('POST', `${API_BASE}/api/media/upload`);
      const token = getAuthToken();
      if (token) {
        xhr.setRequestHeader('Authorization', `Bearer ${token}`);
      }
      xhr.send(formData);
    });

  const handleStartUpload = async () => {
    setIsUploading(true);
    const queued = filesQueue.filter((f) => f.status === 'QUEUED');
    for (const item of queued) {
      setFilesQueue((prev) =>
        prev.map((f) => (f.id === item.id ? { ...f, status: 'UPLOADING' } : f))
      );
      try {
        await uploadSingleFile(item);
      } catch (e) {
        console.warn('Upload item failed:', e);
      }
    }
    setIsUploading(false);
    fetchStatsAndRecent();
  };

  const handleDeleteItem = async (id: number) => {
    const ok = await confirmModal({
      title: language === 'id' ? 'Hapus Media' : 'Delete Media',
      description: language === 'id' ? `Hapus media #${id} dari basis data dan penyimpanan?` : `Delete media #${id} from database and disk?`,
      danger: true,
      confirmLabel: language === 'id' ? 'Hapus' : 'Delete',
      cancelLabel: language === 'id' ? 'Batal' : 'Cancel',
    });
    if (!ok) return;
    try {
      await deleteMedia(id);
      fetchStatsAndRecent();
    } catch (err) {
      await alertModal(t('Failed to delete media item.'));
    }
  };

  const clearCompleted = () =>
    setFilesQueue((prev) => prev.filter((f) => f.status !== 'DONE'));

  /* ─── Metric Card ─── */
  const StatCard = ({
    label,
    value,
    sub,
    icon,
    accent,
  }: {
    label: string;
    value: number | string;
    sub: string;
    icon: React.ReactNode;
    accent: string;
  }) => (
    <div className={`contact-frame p-5 border-l-4 ${accent} bg-paper-pure`}>
      <div className="flex items-start justify-between mb-2">
        <span className="editorial-caption text-ink-muted font-bold">{t(label)}</span>
        <div className="text-ink-muted">{icon}</div>
      </div>
      <div className="text-3xl font-black text-ink tracking-tight font-mono leading-none">
        {value}
      </div>
      <div className="text-[11px] text-ink-muted mt-1.5">{t(sub)}</div>
    </div>
  );

  return (
    <div className="flex-1 flex flex-col bg-paper text-ink min-h-screen">
      <Navbar
        user={user}
        onOpenAuth={() => setIsAuthOpen(true)}
        onOpenSelfie={() => setIsSelfieOpen(true)}
      />

      <main className="flex-1 max-w-6xl mx-auto px-6 sm:px-10 lg:px-12 pt-28 pb-20 w-full">
        {/* Header */}
        <div className="flex items-center gap-4 pb-6 mb-8 border-b border-divider">
          <Link
            href="/gallery"
            className="p-2.5 rounded-xs bg-paper-pure border border-divider text-ink-muted hover:text-ink hover:border-ink transition-colors"
            aria-label={t("Back to gallery")}
          >
            <ArrowLeft className="w-4 h-4" />
          </Link>
          <div className="flex-1">
            <span className="editorial-caption text-vermilion font-bold">{t("Admin Ingest Center")}</span>
            <h1 className="headline-section text-ink mt-0.5">{t("Media Ingestion & Queue")}</h1>
          </div>
          <button onClick={fetchStatsAndRecent} className="btn-ghost text-xs uppercase font-bold py-2 px-3.5">
            <RefreshCw className="w-3.5 h-3.5 text-vermilion" />
            <span>{t("Refresh Queue")}</span>
          </button>
        </div>

        {/* AI Queue Metrics */}
        <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 mb-8">
          <StatCard
            label="Total Media"
            value={stats?.total ?? 0}
            sub={`${stats?.photos ?? 0} ${language === 'id' ? 'foto' : 'photos'} • ${stats?.videos ?? 0} ${language === 'id' ? 'video' : 'videos'}`}
            icon={<Database className="w-4 h-4 text-ink" />}
            accent="border-ink"
          />
          <StatCard
            label={t("In Queue")}
            value={stats?.queue?.pending ?? 0}
            sub={t("Waiting to be processed")}
            icon={<Clock className="w-4 h-4 text-amber-600" />}
            accent="border-amber-500"
          />
          <StatCard
            label={t("Processing Now")}
            value={stats?.queue?.processing ?? 0}
            sub={t("Face detection in progress")}
            icon={<RefreshCw className="w-4 h-4 text-vermilion animate-spin" />}
            accent="border-vermilion"
          />
          <StatCard
            label={t("Photos Ready")}
            value={stats?.queue?.done ?? 0}
            sub={t("Available in gallery")}
            icon={<CheckCircle2 className="w-4 h-4 text-emerald-600" />}
            accent="border-emerald-600"
          />
        </div>

        <div className="grid lg:grid-cols-[1fr_360px] gap-6">
          {/* Left Column: Upload Dropzone & Queue */}
          <div className="space-y-6">
            <div
              onDragEnter={handleDrag}
              onDragLeave={handleDrag}
              onDragOver={handleDrag}
              onDrop={handleDrop}
              onClick={() => fileInputRef.current?.click()}
              className={`contact-frame relative p-10 border-2 border-dashed text-center cursor-pointer transition-all ${
                dragActive
                  ? 'border-vermilion bg-vermilion-light/50'
                  : 'border-divider hover:border-ink bg-paper-pure'
              }`}
            >
              <input
                ref={fileInputRef}
                type="file"
                multiple
                accept="image/*,video/*"
                onChange={handleFileSelect}
                className="hidden"
              />
              <div className="w-12 h-12 rounded-xs bg-paper border border-divider flex items-center justify-center mx-auto mb-4 text-vermilion">
                <UploadCloud className="w-6 h-6" />
              </div>
              <h3 className="text-sm font-bold text-ink uppercase tracking-tight mb-1">
                {t("Drag & Drop Event Media Here")}</h3>
              <p className="text-xs text-ink-muted max-w-xs mx-auto mb-5 leading-relaxed">
                {t("Photos up to 15MB (JPG, PNG, WebP) • Videos up to 3GB (MP4, MOV, WebM). Streamed directly to disk.")}</p>
              <span className="btn-ink text-xs uppercase tracking-wider font-bold py-2 px-4">
                {t("Select Files from Computer")}</span>
            </div>

            {/* Upload Queue List */}
            {filesQueue.length > 0 && (
              <div className="contact-frame p-5 bg-paper-pure">
                <div className="flex items-center justify-between pb-3 mb-3 border-b border-divider">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-bold text-ink uppercase tracking-wider">
                      {t("Upload Batch Queue")}</span>
                    <span className="px-1.5 py-0.5 rounded-xs bg-paper text-ink font-mono text-[10px] font-bold border border-divider">
                      {filesQueue.length} {t("files")}</span>
                  </div>

                  <div className="flex items-center gap-2">
                    <button
                      onClick={clearCompleted}
                      className="btn-ghost text-[11px] uppercase tracking-wider font-bold py-1 px-2.5"
                    >
                      {t("Clear Done")}</button>
                    <button
                      onClick={handleStartUpload}
                      disabled={isUploading || filesQueue.every((f) => f.status === 'DONE')}
                      className="btn-vermilion text-xs uppercase tracking-wider font-bold py-1.5 px-3.5 disabled:opacity-50"
                    >
                      <UploadCloud className="w-3.5 h-3.5" />
                      <span>{isUploading ? t("Streaming…") : t("Start Ingest")}</span>
                    </button>
                  </div>
                </div>

                <div className="space-y-2 max-h-60 overflow-y-auto pr-1">
                  {filesQueue.map((item) => (
                    <div
                      key={item.id}
                      className="flex items-center gap-3 px-3 py-2 rounded-xs bg-paper border border-divider text-xs"
                    >
                      {item.file.type.startsWith('video/') ? (
                        <Film className="w-3.5 h-3.5 text-vermilion shrink-0" />
                      ) : (
                        <ImageIcon className="w-3.5 h-3.5 text-ink-muted shrink-0" />
                      )}
                      <span className="truncate flex-1 text-ink font-semibold">{item.file.name}</span>
                      <span className="text-[10px] text-ink-muted font-mono shrink-0">
                        {(item.file.size / (1024 * 1024)).toFixed(1)} MB
                      </span>

                      {/* Progress bar */}
                      {item.status === 'UPLOADING' && (
                        <div className="w-20 bg-divider rounded-xs h-1.5 overflow-hidden shrink-0">
                          <div
                            className="bg-vermilion h-full rounded-xs transition-all"
                            style={{ width: `${item.progress}%` }}
                          />
                        </div>
                      )}

                      {/* Status */}
                      <span
                        className={`text-[10px] font-mono font-bold shrink-0 ${
                          item.status === 'DONE'
                            ? 'text-emerald-700'
                            : item.status === 'ERROR'
                            ? 'text-vermilion'
                            : item.status === 'UPLOADING'
                            ? 'text-ink'
                            : 'text-ink-muted'
                        }`}
                      >
                        {item.status === 'DONE'
                          ? t("✓ DONE")
                          : item.status === 'ERROR'
                          ? t("✗ FAILED")
                          : item.status === 'UPLOADING'
                          ? `${item.progress}%`
                          : t("QUEUED")}
                      </span>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Ingestion Architecture Specs */}
          <div className="space-y-4">
            <div className="contact-frame p-5 bg-paper-pure">
              <div className="flex items-center gap-2 mb-4">
                <Zap className="w-4 h-4 text-vermilion" />
                <span className="editorial-caption text-ink font-bold">{t("How Upload Works")}</span>
              </div>
              <div className="space-y-3 text-xs">
                {[
                  { step: '01', title: t('Direct Upload'), desc: t('Fast streaming upload directly to storage') },
                  { step: '02', title: t('Fast Previews'), desc: t('Lightweight progressive previews generated') },
                  { step: '03', title: t('Background Queue'), desc: t('Automated background photo processing') },
                  { step: '04', title: t('Face Finder'), desc: t('Smart facial detection and attendee matching') },
                  { step: '05', title: t('Video Scanner'), desc: t('Finds guest moments in event video footage') },
                  { step: '06', title: t('Instant Search'), desc: t('Finds your matched photos in milliseconds') },
                ].map((s) => (
                  <div key={s.step} className="flex items-start gap-2.5">
                    <span className="editorial-caption text-vermilion font-bold shrink-0 mt-0.5">
                      {s.step}
                    </span>
                    <div>
                      <div className="font-bold text-ink">{s.title}</div>
                      <div className="text-[11px] text-ink-muted">{s.desc}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>

            <div className="contact-frame p-5 bg-paper-pure">
              <div className="flex items-center gap-2 mb-3">
                <BarChart3 className="w-4 h-4 text-vermilion" />
                <span className="editorial-caption text-ink font-bold">{t("Queue Metrics")}</span>
              </div>
              {stats ? (
                <div className="space-y-2.5">
                  {[
                    { label: 'Total Ingested', val: stats.total, color: 'bg-ink' },
                    { label: 'Photos Ready', val: stats.queue?.done ?? 0, color: 'bg-emerald-600' },
                    { label: 'In Queue', val: stats.queue?.pending ?? 0, color: 'bg-amber-500' },
                    { label: 'Processing', val: stats.queue?.processing ?? 0, color: 'bg-vermilion' },
                    { label: 'Failed', val: stats.queue?.failed ?? 0, color: 'bg-rose-600' },
                  ].map((row) => {
                    const pct = stats.total > 0 ? Math.round((row.val / stats.total) * 100) : 0;
                    return (
                      <div key={t(row.label)}>
                        <div className="flex items-center justify-between text-[11px] mb-1">
                          <span className="font-bold text-ink">{t(row.label)}</span>
                          <span className="font-mono text-ink-muted">
                            {row.val} ({pct}%)
                          </span>
                        </div>
                        <div className="h-1 bg-divider rounded-xs overflow-hidden">
                          <div className={`h-full ${row.color} transition-all`} style={{ width: `${pct}%` }} />
                        </div>
                      </div>
                    );
                  })}
                  {((stats.queue?.pending ?? 0) + (stats.queue?.processing ?? 0)) > 0 && (
                    <div className="pt-2 border-t border-divider text-[10px] text-ink-muted flex items-center gap-1.5 font-mono">
                      <Clock className="w-3 h-3 text-[#5076AE]" />
                      <span>{t("Estimated queue wait: ~")}{Math.ceil(((stats.queue?.pending ?? 0) + (stats.queue?.processing ?? 0)) * 1.5)}s ({t("estimate")})</span>
                    </div>
                  )}
                </div>
              ) : (
                <div className="text-center py-4 text-xs text-ink-muted">{t("Loading metrics…")}</div>
              )}
            </div>
          </div>
        </div>

        {/* Recently Ingested Media Table */}
        <div className="mt-10">
          <div className="flex items-center justify-between pb-3 mb-4 border-b border-divider">
            <span className="editorial-caption text-ink font-bold">{t("Catalog Ingest History")}</span>
            <span className="editorial-caption text-ink-muted">{recentMedia.length} {" "}{t("ITEMS LOADED")}</span>
          </div>

          {recentMedia.length > 0 ? (
            <div className="contact-frame overflow-hidden bg-paper-pure p-0">
              <div className="overflow-x-auto">
                <table className="w-full text-left text-xs text-ink">
                  <thead className="bg-paper text-ink-muted uppercase text-[10px] tracking-wider border-b border-divider font-mono">
                    <tr>
                      <th className="py-2.5 px-4">{t("Thumbnail")}</th>
                      <th className="py-2.5 px-4">ID</th>
                      <th className="py-2.5 px-4">{t("Type")}</th>
                      <th className="py-2.5 px-4">{t("Status")}</th>
                      <th className="py-2.5 px-4 text-right">{t("Action")}</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-divider font-medium">
                    {recentMedia.map((m) => (
                      <tr key={m.id} className="hover:bg-paper/50 transition-colors">
                        <td className="py-2 px-4">
                          <img
                            src={`${API_BASE}${m.thumbnailUrl}`}
                            alt="thumb"
                            className="w-9 h-9 rounded-xs object-cover bg-ink border border-divider"
                          />
                        </td>
                        <td className="py-2 px-4 font-mono text-ink-muted text-xs">#{m.id}</td>
                        <td className="py-2 px-4">
                          <span className="editorial-caption text-ink font-bold">{t(m.type)}</span>
                        </td>
                        <td className="py-2 px-4 font-mono text-[11px]">
                          {m.aiStatus === 'DONE' ? (
                            <span className="text-emerald-700 flex items-center gap-1">
                              <CheckCircle2 className="w-3.5 h-3.5" /> {t("INDEXED")}</span>
                          ) : m.aiStatus === 'PROCESSING' ? (
                            <span className="text-vermilion flex items-center gap-1">
                              <RefreshCw className="w-3.5 h-3.5 animate-spin" /> {t("RUNNING")}</span>
                          ) : m.aiStatus === 'FAILED' ? (
                            <span className="text-rose-600 flex items-center gap-1 font-semibold" title={(m as any).aiError || ''}>
                              <AlertCircle className="w-3.5 h-3.5" /> {t("FAILED")}</span>
                          ) : (
                            <span className="text-amber-600 flex items-center gap-1">
                              <Clock className="w-3.5 h-3.5" /> {t("QUEUED")}</span>
                          )}
                        </td>
                        <td className="py-2 px-4 text-right">
                          <button type="button" aria-label={t("Delete media item")}
                            onClick={() => handleDeleteItem(m.id)}
                            className="cam-icon-button p-1 rounded-xs text-ink-muted hover:text-vermilion transition-colors"
                            title={t("Delete media item")}
                          >
                            <Trash2 className="w-3.5 h-3.5" />
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : (
            <div className="contact-frame p-8 text-center text-xs text-ink-muted bg-paper-pure">
              {t("No media in catalog yet.")}</div>
          )}
        </div>
      </main>

      {/* Modals */}
      <UserAuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        currentUser={user}
        onUserSelected={(u) => setUser(u)}
      />

      {user && (
        <CamBoothModal
          isOpen={isSelfieOpen}
          onClose={() => setIsSelfieOpen(false)}
          user={user}
          onSuccess={() => setUser({ ...user, hasScannedFace: true })}
        />
      )}
    </div>
  );
}
