'use client';

import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  Printer,
  Search,
  Sparkles,
  AlertCircle,
  Camera,
  Eye,
  Download,
  ExternalLink,
  Copy,
  Check,
  X,
  Film,
  Image as ImageIcon,
  QrCode,
  FileArchive,
  RefreshCw,
  Globe,
  Lock,
  CheckSquare,
  Square,
  ChevronDown,
  Layers,
} from 'lucide-react';
import AdminPortalShell from '../../../components/admin/AdminPortalShell';
import { dispatchAdminSessionReprint } from '../../../components/admin/adminBridgeHelpers';
import LocalQRCode from '../../../components/LocalQRCode';
import { printImageViaBrowser } from '../../../lib/photobooth/printA5';
import type { BoothLayout } from '../../../lib/photobooth/designs';
import {
  BoothPublicGallerySummary,
  BoothSessionHistoryItem,
  BoothSettingsData,
  bulkUpdateBoothPublicVisibility,
  getBoothHistory,
  updateBoothSessionPublicVisibility,
} from '../../../lib/api';

function withDownloadQuery(url?: string | null): string {
  if (!url) return '#';
  return url.includes('?') ? `${url}&download=1` : `${url}?download=1`;
}

function resolveFullClaimUrl(claimUrl?: string | null): string {
  if (!claimUrl) return '';
  if (claimUrl.startsWith('http')) return claimUrl;
  const origin =
    (typeof window !== 'undefined' ? window.location.origin : '') ||
    'https://cam.powerplay.my.id';
  return `${origin.replace(/\/$/, '')}${claimUrl}`;
}

function resolveAssetKeyFromMediaUrl(url: string, prefix: 'raw:' | 'rawVideo:'): string {
  const cleanPath = (url || '').split('?')[0];
  const base = cleanPath.split('/').pop() || '';
  return `${prefix}${base}`;
}

function getSessionPublishableCount(item: BoothSessionHistoryItem): number {
  if (item.publicGallery?.availableAssets && item.publicGallery.availableAssets.length > 0) {
    return item.publicGallery.availableAssets.length;
  }
  return item.stripUrl ? 1 : 0;
}

type ModalTab = 'strip' | 'video' | 'boomerang' | 'gif' | 'raw' | 'qr';

function SessionPreviewModal({
  item,
  isId,
  reprintingId,
  togglingKey,
  onClose,
  onReprint,
  onToggleAsset,
  onApplyPreset,
}: {
  item: BoothSessionHistoryItem;
  isId: boolean;
  reprintingId: string | null;
  togglingKey: string | null;
  onClose: () => void;
  onReprint: (sessionId: string) => void;
  onToggleAsset: (sessionId: string, assetKey: string, nextPublic: boolean) => void;
  onApplyPreset: (sessionId: string, isPublic: boolean, preset?: 'strip' | 'strip_video' | 'all') => void;
}) {
  const [tab, setTab] = useState<ModalTab>(item.stripUrl ? 'strip' : 'qr');
  const [copied, setCopied] = useState(false);

  const pub = item.publicGallery;
  const publishedSet = useMemo(
    () => new Set<string>(pub?.publishedAssetKeys || []),
    [pub?.publishedAssetKeys]
  );
  const hasAnyAssets = getSessionPublishableCount(item) > 0;
  const galleryFolderUrl = `/events/${encodeURIComponent(item.event.slug || 'powerplay-3')}?folder=Photobooth`;

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [onClose]);

  const fullClaimUrl = resolveFullClaimUrl(item.claimUrl);
  const rawStills = item.rawStillUrls || [];
  const rawVideos = item.rawVideoUrls || [];

  const tabs: { id: ModalTab; label: string; show: boolean }[] = [
    { id: 'strip', label: isId ? 'Hasil Strip' : 'Final Strip', show: Boolean(item.stripUrl) },
    { id: 'video', label: 'Video MP4', show: Boolean(item.videoUrl) },
    { id: 'boomerang', label: 'Boomerang', show: Boolean(item.boomerangUrl) },
    { id: 'gif', label: 'GIF', show: Boolean(item.gifUrl) },
    {
      id: 'raw',
      label: `${isId ? 'Foto Satuan' : 'Raw Takes'} (${rawStills.length})`,
      show: rawStills.length > 0 || rawVideos.length > 0,
    },
    { id: 'qr', label: isId ? 'QR & Klaim' : 'QR & Claim', show: Boolean(fullClaimUrl) },
  ];

  const handleCopyClaim = async () => {
    if (!fullClaimUrl) return;
    try {
      await navigator.clipboard.writeText(fullClaimUrl);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {}
  };

  return (
    <div
      className="fixed inset-0 z-[120] bg-[#102624]/75 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5 overflow-y-auto"
      role="dialog"
      aria-modal="true"
      aria-label="Hasil Sesi Photobooth"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div className="bg-white dark:bg-[#1E1F22] w-full max-w-4xl max-h-[92vh] rounded-3xl border border-[#2B2B2B]/15 dark:border-white/15 shadow-2xl flex flex-col overflow-hidden">
        {/* Modal Header */}
        <div className="px-5 py-4 bg-[#FAF7F0] dark:bg-[#282A2E] border-b border-[#2B2B2B]/10 dark:border-white/10 flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <div className="flex flex-wrap items-center gap-2">
              <h3 className="text-base sm:text-lg font-black text-[#1E2D4D] dark:text-[#E3E3E3] truncate">
                {item.lead?.name || item.event.title}
              </h3>
              <span
                className={`px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                  item.isUnlocked
                    ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/35'
                    : 'bg-amber-50 text-amber-800 border border-amber-300 dark:bg-amber-500/20 dark:text-amber-300 dark:border-amber-500/35'
                }`}
              >
                {item.isUnlocked ? (isId ? 'Sudah Diklaim' : 'Claimed') : (isId ? 'Belum Dibuka' : 'Unclaimed')}
              </span>
              {hasAnyAssets && (
                <span
                  className={`px-2.5 py-0.5 rounded-full text-[10px] font-black inline-flex items-center gap-1 ${
                    pub?.isPublic
                      ? 'bg-[#E6F4EA] text-[#137333] border border-[#137333]/25 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/35'
                      : 'bg-gray-100 text-gray-600 border border-gray-300 dark:bg-white/10 dark:text-[#9AA0A6] dark:border-white/15'
                  }`}
                >
                  {pub?.isPublic ? <Globe className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                  <span>
                    {pub?.isPublic
                      ? isId
                        ? `Publik (${pub.publishedCount} item)`
                        : `Public (${pub.publishedCount})`
                      : isId
                      ? 'Privat (Belum di Galeri)'
                      : 'Private'}
                  </span>
                </span>
              )}
            </div>
            <p className="text-[11px] font-mono text-[#5C6573] dark:text-[#9AA0A6] mt-0.5 truncate">
              {item.layout} · {item.style} · {new Date(item.createdAt).toLocaleString('id-ID', { dateStyle: 'medium', timeStyle: 'short' })} · {item.sessionId}
            </p>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {hasAnyAssets && (
              <div className="hidden sm:flex items-center gap-1.5">
                {!pub?.isPublic ? (
                  <>
                    <button
                      type="button"
                      disabled={Boolean(togglingKey)}
                      onClick={() => onApplyPreset(item.sessionId, true, 'strip')}
                      className="px-3 py-1.5 rounded-xl bg-[#137333] hover:bg-[#0f5e29] text-white text-[11px] font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Globe className="w-3.5 h-3.5" />
                      <span>{togglingKey === `${item.sessionId}:preset` ? 'Menyimpan…' : 'Publikasikan Strip'}</span>
                    </button>
                    <button
                      type="button"
                      disabled={Boolean(togglingKey)}
                      onClick={() => onApplyPreset(item.sessionId, true, 'all')}
                      className="px-3 py-1.5 rounded-xl border border-[#137333]/30 dark:border-emerald-500/35 bg-white dark:bg-[#1E1F22] hover:bg-[#E6F4EA] dark:hover:bg-emerald-500/20 text-[#137333] dark:text-emerald-300 text-[11px] font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>Semua Aset</span>
                    </button>
                  </>
                ) : (
                  <>
                    <a
                      href={galleryFolderUrl}
                      target="_blank"
                      rel="noreferrer"
                      className="px-3 py-1.5 rounded-xl border border-[#137333]/30 dark:border-emerald-500/35 bg-[#E6F4EA] dark:bg-emerald-500/20 hover:bg-[#d7eedd] dark:hover:bg-emerald-500/30 text-[#137333] dark:text-emerald-300 text-[11px] font-black inline-flex items-center gap-1"
                    >
                      <ExternalLink className="w-3 h-3" />
                      <span>Buka di Galeri</span>
                    </a>
                    <button
                      type="button"
                      disabled={Boolean(togglingKey)}
                      onClick={() => onApplyPreset(item.sessionId, false)}
                      className="px-3 py-1.5 rounded-xl border border-red-300 dark:border-red-500/40 bg-white dark:bg-[#1E1F22] hover:bg-red-50 dark:hover:bg-red-500/20 text-red-700 dark:text-red-300 text-[11px] font-black inline-flex items-center gap-1 cursor-pointer disabled:opacity-50"
                    >
                      <Lock className="w-3 h-3" />
                      <span>Privatkan Semua</span>
                    </button>
                  </>
                )}
              </div>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Tutup"
              className="w-9 h-9 rounded-full border border-[#2B2B2B]/15 dark:border-white/15 bg-white dark:bg-[#1E1F22] hover:bg-red-50 dark:hover:bg-red-500/20 hover:text-red-700 dark:hover:text-red-300 text-[#1E2D4D] dark:text-[#E3E3E3] flex items-center justify-center shrink-0 cursor-pointer"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Modal Tab Switcher */}
        <div className="px-5 py-2.5 bg-white dark:bg-[#1E1F22] border-b border-[#2B2B2B]/10 dark:border-white/10 flex flex-wrap items-center gap-1.5 shrink-0">
          {tabs
            .filter((t) => t.show)
            .map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setTab(t.id)}
                className={`px-3 py-1.5 rounded-xl text-xs font-black transition-colors cursor-pointer border ${
                  tab === t.id
                    ? 'bg-[#84254f] text-[#fff8dd] border-[#5b1c39]'
                    : 'bg-[#FAF7F0] dark:bg-[#282A2E] text-[#1E2D4D] dark:text-[#E3E3E3] border-[#2B2B2B]/12 dark:border-white/15 hover:bg-[#f8e6b9] dark:hover:bg-[#33363C]'
                }`}
              >
                {t.label}
              </button>
            ))}
        </div>

        {/* Modal Content Stage */}
        <div className="flex-1 min-h-0 overflow-y-auto p-5 bg-[#FAF7F0]/65 dark:bg-[#131314] flex flex-col items-center justify-center">
          {tab === 'strip' && item.stripUrl && (
            <div className="flex flex-col items-center gap-3 w-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.stripUrl}
                alt={`Hasil Strip ${item.sessionId}`}
                className="max-h-[52vh] w-auto max-w-full object-contain rounded-xl shadow-[0_14px_34px_-12px_rgba(24,34,52,0.35)] border border-[#2B2B2B]/10 bg-white"
              />
              <button
                type="button"
                disabled={Boolean(togglingKey)}
                onClick={() => onToggleAsset(item.sessionId, 'strip', !publishedSet.has('strip'))}
                className={`px-4 py-2 rounded-xl text-xs font-black inline-flex items-center gap-2 border cursor-pointer transition-colors disabled:opacity-50 ${
                  publishedSet.has('strip')
                    ? 'bg-[#E6F4EA] text-[#137333] border-[#137333]/35 hover:bg-red-50 hover:text-red-700 hover:border-red-300'
                    : 'bg-[#137333] text-white border-[#137333] hover:bg-[#0f5e29]'
                }`}
              >
                {publishedSet.has('strip') ? <Check className="w-3.5 h-3.5" /> : <Globe className="w-3.5 h-3.5" />}
                <span>
                  {togglingKey === `${item.sessionId}:strip`
                    ? 'Memperbarui…'
                    : publishedSet.has('strip')
                    ? 'Strip Tampil di Galeri Publik (Klik untuk Tarik)'
                    : 'Tampilkan Strip Ini di Galeri Publik'}
                </span>
              </button>
            </div>
          )}

          {tab === 'video' && item.videoUrl && (
            <div className="flex flex-col items-center gap-3 w-full">
              <video
                key={item.videoUrl}
                src={item.videoUrl}
                controls
                autoPlay
                loop
                muted
                playsInline
                preload="metadata"
                className="max-h-[52vh] w-auto max-w-full object-contain rounded-xl shadow-lg bg-black"
              />
              <button
                type="button"
                disabled={Boolean(togglingKey)}
                onClick={() => onToggleAsset(item.sessionId, 'video', !publishedSet.has('video'))}
                className={`px-4 py-2 rounded-xl text-xs font-black inline-flex items-center gap-2 border cursor-pointer transition-colors disabled:opacity-50 ${
                  publishedSet.has('video')
                    ? 'bg-[#E6F4EA] text-[#137333] border-[#137333]/35 hover:bg-red-50 hover:text-red-700 hover:border-red-300'
                    : 'bg-[#137333] text-white border-[#137333] hover:bg-[#0f5e29]'
                }`}
              >
                {publishedSet.has('video') ? <Check className="w-3.5 h-3.5" /> : <Globe className="w-3.5 h-3.5" />}
                <span>
                  {togglingKey === `${item.sessionId}:video`
                    ? 'Memperbarui…'
                    : publishedSet.has('video')
                    ? 'Video Tampil di Galeri Publik (Klik untuk Tarik)'
                    : 'Tampilkan Video Strip di Galeri Publik'}
                </span>
              </button>
            </div>
          )}

          {tab === 'boomerang' && item.boomerangUrl && (
            <div className="flex flex-col items-center gap-3 w-full">
              <video
                key={item.boomerangUrl}
                src={item.boomerangUrl}
                controls
                autoPlay
                loop
                muted
                playsInline
                preload="metadata"
                className="max-h-[52vh] w-auto max-w-full object-contain rounded-xl shadow-lg bg-black"
              />
              <button
                type="button"
                disabled={Boolean(togglingKey)}
                onClick={() => onToggleAsset(item.sessionId, 'boomerang', !publishedSet.has('boomerang'))}
                className={`px-4 py-2 rounded-xl text-xs font-black inline-flex items-center gap-2 border cursor-pointer transition-colors disabled:opacity-50 ${
                  publishedSet.has('boomerang')
                    ? 'bg-[#E6F4EA] text-[#137333] border-[#137333]/35 hover:bg-red-50 hover:text-red-700 hover:border-red-300'
                    : 'bg-[#137333] text-white border-[#137333] hover:bg-[#0f5e29]'
                }`}
              >
                {publishedSet.has('boomerang') ? <Check className="w-3.5 h-3.5" /> : <Globe className="w-3.5 h-3.5" />}
                <span>
                  {togglingKey === `${item.sessionId}:boomerang`
                    ? 'Memperbarui…'
                    : publishedSet.has('boomerang')
                    ? 'Boomerang Tampil di Galeri Publik (Klik untuk Tarik)'
                    : 'Tampilkan Boomerang di Galeri Publik'}
                </span>
              </button>
            </div>
          )}

          {tab === 'gif' && item.gifUrl && (
            <div className="flex flex-col items-center gap-3 w-full">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img
                src={item.gifUrl}
                alt={`Animasi GIF ${item.sessionId}`}
                className="max-h-[56vh] w-auto max-w-full object-contain rounded-xl shadow-lg"
              />
            </div>
          )}

          {tab === 'raw' && (
            <div className="w-full space-y-5">
              {rawStills.length > 0 && (
                <div>
                  <div className="flex items-center justify-between gap-2 mb-2.5">
                    <p className="text-xs font-black text-[#1E2D4D] dark:text-[#E3E3E3] flex items-center gap-1.5">
                      <ImageIcon className="w-4 h-4 text-[#84254f] dark:text-[#F48FB1]" />
                      <span>Foto Satuan HD ({rawStills.length})</span>
                    </p>
                    <button
                      type="button"
                      disabled={Boolean(togglingKey)}
                      onClick={() => onApplyPreset(item.sessionId, true, 'all')}
                      className="px-2.5 py-1 rounded-lg border border-[#137333]/30 dark:border-emerald-500/35 bg-white dark:bg-[#282A2E] hover:bg-[#E6F4EA] dark:hover:bg-emerald-500/20 text-[#137333] dark:text-emerald-300 text-[11px] font-black cursor-pointer disabled:opacity-50"
                    >
                      + Tampilkan Semua ke Galeri
                    </button>
                  </div>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {rawStills.map((src, idx) => {
                      const assetKey = resolveAssetKeyFromMediaUrl(src, 'raw:');
                      const isAssetPub = publishedSet.has(assetKey);
                      const isBusy = togglingKey === `${item.sessionId}:${assetKey}`;
                      return (
                        <div key={idx} className="bg-white dark:bg-[#1E1F22] rounded-xl border border-[#2B2B2B]/12 dark:border-white/12 overflow-hidden shadow-xs">
                          <div className="relative">
                            {/* eslint-disable-next-line @next/next/no-img-element */}
                            <img
                              src={src}
                              alt={`Pose ${idx + 1}`}
                              className="w-full aspect-[4/3] object-cover bg-[#102624]"
                            />
                            {isAssetPub && (
                              <span className="absolute top-1.5 left-1.5 px-2 py-0.5 rounded-full bg-[#137333] text-white text-[9.5px] font-black flex items-center gap-1 shadow">
                                <Globe className="w-2.5 h-2.5" />
                                <span>Publik</span>
                              </span>
                            )}
                          </div>
                          <div className="px-2.5 py-2 flex items-center justify-between gap-1 text-[11px] font-bold text-[#1E2D4D] dark:text-[#E3E3E3]">
                            <span>Pose #{idx + 1}</span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={Boolean(togglingKey)}
                                onClick={() => onToggleAsset(item.sessionId, assetKey, !isAssetPub)}
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-black border cursor-pointer transition-colors disabled:opacity-50 ${
                                  isAssetPub
                                    ? 'bg-[#E6F4EA] dark:bg-emerald-500/20 text-[#137333] dark:text-emerald-300 border-[#137333]/35 dark:border-emerald-500/35 hover:bg-red-50 dark:hover:bg-red-500/20 hover:text-red-700 dark:hover:text-red-300'
                                    : 'bg-white dark:bg-[#282A2E] text-[#1E2D4D] dark:text-[#E3E3E3] border-[#2B2B2B]/15 dark:border-white/15 hover:bg-[#137333] hover:text-white'
                                }`}
                              >
                                {isBusy ? '…' : isAssetPub ? '✓ Galeri' : '+ Publik'}
                              </button>
                              <a
                                href={withDownloadQuery(src)}
                                download={`${item.sessionId}_pose_${idx + 1}.jpg`}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#FAF7F0] dark:bg-[#282A2E] text-[#1E2D4D] dark:text-[#E3E3E3] hover:bg-[#84254f] hover:text-white transition-colors"
                                title="Unduh Pose"
                              >
                                <Download className="w-3 h-3" />
                              </a>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {rawVideos.length > 0 && (
                <div>
                  <p className="text-xs font-black text-[#1E2D4D] dark:text-[#E3E3E3] mb-2.5 flex items-center gap-1.5">
                    <Film className="w-4 h-4 text-[#D12730] dark:text-[#F28B82]" />
                    <span>Klip Live Photo ({rawVideos.length})</span>
                  </p>
                  <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                    {rawVideos.map((vsrc, idx) => {
                      const assetKey = resolveAssetKeyFromMediaUrl(vsrc, 'rawVideo:');
                      const isAssetPub = publishedSet.has(assetKey);
                      const isBusy = togglingKey === `${item.sessionId}:${assetKey}`;
                      return (
                        <div key={idx} className="bg-white dark:bg-[#1E1F22] rounded-xl border border-[#2B2B2B]/12 dark:border-white/12 overflow-hidden shadow-xs">
                          <video
                            src={vsrc}
                            controls
                            muted
                            loop
                            playsInline
                            preload="metadata"
                            className="w-full aspect-[4/3] object-cover bg-black"
                          />
                          <div className="px-2.5 py-2 flex items-center justify-between gap-1 text-[11px] font-bold text-[#1E2D4D] dark:text-[#E3E3E3]">
                            <span>Klip #{idx + 1}</span>
                            <div className="flex items-center gap-1">
                              <button
                                type="button"
                                disabled={Boolean(togglingKey)}
                                onClick={() => onToggleAsset(item.sessionId, assetKey, !isAssetPub)}
                                className={`inline-flex items-center gap-1 px-2 py-1 rounded-lg text-[10px] font-black border cursor-pointer transition-colors disabled:opacity-50 ${
                                  isAssetPub
                                    ? 'bg-[#E6F4EA] dark:bg-emerald-500/20 text-[#137333] dark:text-emerald-300 border-[#137333]/35 dark:border-emerald-500/35 hover:bg-red-50 dark:hover:bg-red-500/20 hover:text-red-700 dark:hover:text-red-300'
                                    : 'bg-white dark:bg-[#282A2E] text-[#1E2D4D] dark:text-[#E3E3E3] border-[#2B2B2B]/15 dark:border-white/15 hover:bg-[#137333] hover:text-white'
                                }`}
                              >
                                {isBusy ? '…' : isAssetPub ? '✓ Galeri' : '+ Publik'}
                              </button>
                              <a
                                href={withDownloadQuery(vsrc)}
                                download={`${item.sessionId}_clip_${idx + 1}.mp4`}
                                className="inline-flex items-center gap-1 px-2 py-1 rounded-lg bg-[#FAF7F0] dark:bg-[#282A2E] text-[#1E2D4D] dark:text-[#E3E3E3] hover:bg-[#84254f] hover:text-white transition-colors"
                              >
                                <Download className="w-3 h-3" />
                              </a>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}
            </div>
          )}

          {tab === 'qr' && fullClaimUrl && (
            <div className="flex flex-col items-center text-center gap-3 py-2">
              <div className="p-4 bg-white rounded-2xl border border-[#2B2B2B]/15 shadow-sm">
                <LocalQRCode value={fullClaimUrl} size={220} />
              </div>
              <p className="text-xs font-bold text-[#5C6573] dark:text-[#9AA0A6] max-w-md">
                {isId
                  ? 'Tunjukkan QR ini jika pengunjung lupa scan di bilik foto, atau salin tautannya untuk dikirim lewat WhatsApp.'
                  : 'Show this QR to the guest or copy the claim link directly.'}
              </p>
              <div className="flex flex-wrap items-center justify-center gap-2">
                <button
                  type="button"
                  onClick={() => void handleCopyClaim()}
                  className="px-3.5 py-2 rounded-xl border border-[#2B2B2B]/15 dark:border-white/15 bg-white dark:bg-[#282A2E] hover:bg-[#FAF7F0] dark:hover:bg-[#33363C] text-xs font-black text-[#1E2D4D] dark:text-[#E3E3E3] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  {copied ? <Check className="w-3.5 h-3.5 text-emerald-600 dark:text-emerald-400" /> : <Copy className="w-3.5 h-3.5" />}
                  <span>{copied ? 'Tautan Tersalin!' : 'Salin Link Klaim'}</span>
                </button>
                <a
                  href={fullClaimUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="px-3.5 py-2 rounded-xl bg-[#425D9A] hover:bg-[#354c82] text-white text-xs font-black inline-flex items-center gap-1.5"
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>Buka Halaman Klaim</span>
                </a>
              </div>
            </div>
          )}

          {!item.stripUrl && tab !== 'qr' && (
            <p className="text-xs font-bold text-[#5C6573] dark:text-[#9AA0A6] py-10">
              {isId
                ? 'Berkas foto untuk sesi ini belum selesai terunggah atau telah dibersihkan.'
                : 'Media files for this session are not available on disk.'}
            </p>
          )}
        </div>

        {/* Modal Footer Actions */}
        <div className="px-5 py-3.5 bg-white dark:bg-[#1E1F22] border-t border-[#2B2B2B]/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2 shrink-0">
          <div className="flex flex-wrap items-center gap-2">
            {item.stripUrl && (
              <a
                href={withDownloadQuery(item.stripUrl)}
                download={`${item.sessionId}_strip.png`}
                className="px-3.5 py-2 rounded-xl bg-[#84254f] hover:bg-[#6b1d40] text-white text-xs font-black inline-flex items-center gap-1.5"
              >
                <Download className="w-3.5 h-3.5" />
                <span>Unduh Strip PNG</span>
              </a>
            )}
            {item.videoUrl && (
              <a
                href={withDownloadQuery(item.videoUrl)}
                download={`${item.sessionId}_video.mp4`}
                className="px-3 py-2 rounded-xl border border-[#2B2B2B]/15 dark:border-white/15 bg-[#FAF7F0] dark:bg-[#282A2E] hover:bg-white dark:hover:bg-[#33363C] text-[#1E2D4D] dark:text-[#E3E3E3] text-xs font-black inline-flex items-center gap-1.5"
              >
                <Film className="w-3.5 h-3.5 text-[#D12730] dark:text-[#F28B82]" />
                <span>MP4</span>
              </a>
            )}
            {item.boomerangUrl && (
              <a
                href={withDownloadQuery(item.boomerangUrl)}
                download={`${item.sessionId}_boomerang.mp4`}
                className="px-3 py-2 rounded-xl border border-[#2B2B2B]/15 dark:border-white/15 bg-[#FAF7F0] dark:bg-[#282A2E] hover:bg-white dark:hover:bg-[#33363C] text-[#1E2D4D] dark:text-[#E3E3E3] text-xs font-black inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5 text-[#84254f] dark:text-[#F48FB1]" />
                <span>Boomerang</span>
              </a>
            )}
            {item.downloadAllUrl && (
              <a
                href={item.downloadAllUrl}
                download={`${item.sessionId}.zip`}
                className="px-3 py-2 rounded-xl border border-[#2B2B2B]/15 dark:border-white/15 bg-[#FAF7F0] dark:bg-[#282A2E] hover:bg-white dark:hover:bg-[#33363C] text-[#1E2D4D] dark:text-[#E3E3E3] text-xs font-black inline-flex items-center gap-1.5"
              >
                <FileArchive className="w-3.5 h-3.5 text-[#425D9A] dark:text-[#8AB4F8]" />
                <span>Semua (ZIP)</span>
              </a>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {item.stripUrl && (
              <button
                type="button"
                onClick={() =>
                  printImageViaBrowser(
                    item.stripUrl!,
                    (item.layout as BoothLayout) || 'a5-collage',
                    `PowerPlay 3.0 (${item.sessionId})`
                  )
                }
                className="px-3.5 py-2 rounded-xl border border-[#2B2B2B]/15 dark:border-white/15 bg-white dark:bg-[#282A2E] hover:bg-[#FAF7F0] dark:hover:bg-[#33363C] text-[#1E2D4D] dark:text-[#E3E3E3] text-xs font-black inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Printer className="w-3.5 h-3.5" />
                <span>Cetak A5 (Browser)</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onReprint(item.sessionId)}
              disabled={reprintingId === item.sessionId}
              className="px-3.5 py-2 rounded-xl border border-[#2B2B2B]/15 bg-[#FFD100] hover:bg-[#F2C600] text-[#1E2D4D] dark:text-[#1E2D4D] text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
            >
              <Printer className="w-3.5 h-3.5" />
              <span>{reprintingId === item.sessionId ? 'Mencetak…' : 'Cetak Ulang (Bridge)'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
}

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
  const [visibilityFilter, setVisibilityFilter] = useState<'ALL' | 'PUBLIC' | 'PRIVATE'>('ALL');
  const [selectedSessionIds, setSelectedSessionIds] = useState<string[]>([]);
  const [bulkPreset, setBulkPreset] = useState<'strip' | 'strip_video' | 'all'>('all');
  const [bulkBusy, setBulkBusy] = useState(false);
  const [bulkProgress, setBulkProgress] = useState<{ done: number; total: number; label: string } | null>(null);
  const [bulkMenuOpen, setBulkMenuOpen] = useState(false);
  const [confirmMassAction, setConfirmMassAction] = useState<{
    isPublic: boolean;
    preset: 'strip' | 'strip_video' | 'all';
    sessionIds: string[];
    title: string;
    description: string;
  } | null>(null);
  const bulkCancelRef = useRef(false);
  const bulkMenuRef = useRef<HTMLDivElement | null>(null);
  const [togglingKey, setTogglingKey] = useState<string | null>(null);
  const [reprintingId, setReprintingId] = useState<string | null>(null);
  const [reprintMsg, setReprintMsg] = useState<string | null>(null);
  const [previewItem, setPreviewItem] = useState<BoothSessionHistoryItem | null>(null);
  const reprintBusyRef = useRef(false);

  const showToast = useCallback((msg: string) => {
    setReprintMsg(msg);
    setTimeout(() => {
      setReprintMsg((prev) => (prev === msg ? null : prev));
    }, 4500);
  }, []);

  const loadHistory = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const items = await getBoothHistory();
      setHistory(items || []);
      setPreviewItem((prev) => {
        if (!prev) return null;
        return (items || []).find((i) => i.sessionId === prev.sessionId) || prev;
      });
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

  useEffect(() => {
    if (!bulkMenuOpen) return;
    const handleOutside = (e: MouseEvent) => {
      if (bulkMenuRef.current && !bulkMenuRef.current.contains(e.target as Node)) {
        setBulkMenuOpen(false);
      }
    };
    const handleEsc = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setBulkMenuOpen(false);
    };
    window.addEventListener('mousedown', handleOutside);
    window.addEventListener('keydown', handleEsc);
    return () => {
      window.removeEventListener('mousedown', handleOutside);
      window.removeEventListener('keydown', handleEsc);
    };
  }, [bulkMenuOpen]);

  const publicSummaryStats = useMemo(() => {
    let publicSessions = 0;
    let publicAssets = 0;
    let privateReady = 0;
    for (const item of history) {
      if (item.publicGallery?.isPublic) {
        publicSessions += 1;
        publicAssets += item.publicGallery.publishedCount || 0;
      } else if (getSessionPublishableCount(item) > 0) {
        privateReady += 1;
      }
    }
    const primarySlug = history[0]?.event?.slug || 'powerplay-3';
    return { publicSessions, publicAssets, privateReady, primarySlug };
  }, [history]);

  const filtered = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    return history.filter((item) => {
      if (claimFilter === 'CLAIMED' && !item.isUnlocked) return false;
      if (claimFilter === 'UNCLAIMED' && item.isUnlocked) return false;
      if (visibilityFilter === 'PUBLIC' && !item.publicGallery?.isPublic) return false;
      if (visibilityFilter === 'PRIVATE' && item.publicGallery?.isPublic) return false;
      if (!q) return true;
      return (
        item.sessionId.toLowerCase().includes(q) ||
        (item.event?.title && item.event.title.toLowerCase().includes(q)) ||
        (item.lead?.name && item.lead.name.toLowerCase().includes(q))
      );
    });
  }, [history, searchQuery, claimFilter, visibilityFilter]);

  const allPublishableIds = useMemo(
    () => history.filter((item) => getSessionPublishableCount(item) > 0).map((item) => item.sessionId),
    [history]
  );

  const publicSessionIds = useMemo(
    () => history.filter((item) => item.publicGallery?.isPublic).map((item) => item.sessionId),
    [history]
  );

  const selectableFilteredIds = useMemo(
    () => filtered.filter((item) => getSessionPublishableCount(item) > 0).map((item) => item.sessionId),
    [filtered]
  );

  const allSelectableChecked =
    selectableFilteredIds.length > 0 &&
    selectableFilteredIds.every((sid) => selectedSessionIds.includes(sid));

  const toggleSelectSession = (sessionId: string) => {
    setSelectedSessionIds((prev) =>
      prev.includes(sessionId) ? prev.filter((id) => id !== sessionId) : [...prev, sessionId]
    );
  };

  const toggleSelectAllFiltered = () => {
    if (allSelectableChecked) {
      const filteredSet = new Set(selectableFilteredIds);
      setSelectedSessionIds((prev) => prev.filter((id) => !filteredSet.has(id)));
    } else {
      setSelectedSessionIds((prev) => Array.from(new Set([...prev, ...selectableFilteredIds])));
    }
  };

  const syncUpdatedPublicGallery = useCallback(
    (sessionId: string, publicGallery: BoothPublicGallerySummary) => {
      setHistory((prev) =>
        prev.map((h) => (h.sessionId === sessionId ? { ...h, publicGallery } : h))
      );
      setPreviewItem((prev) =>
        prev && prev.sessionId === sessionId ? { ...prev, publicGallery } : prev
      );
    },
    []
  );

  const handleToggleAsset = async (sessionId: string, assetKey: string, nextPublic: boolean) => {
    if (togglingKey || bulkBusy) return;
    setTogglingKey(`${sessionId}:${assetKey}`);
    try {
      const res = await updateBoothSessionPublicVisibility(sessionId, {
        assetKeys: [assetKey],
        mode: nextPublic ? 'add' : 'remove',
      });
      syncUpdatedPublicGallery(sessionId, res.publicGallery);
      showToast(res.message || (nextPublic ? 'Ditampilkan di galeri publik.' : 'Ditarik dari galeri publik.'));
    } catch (err: any) {
      showToast(err?.message || 'Gagal memperbarui visibilitas publik.');
    } finally {
      setTogglingKey(null);
    }
  };

  const handleApplyPreset = async (
    sessionId: string,
    isPublic: boolean,
    preset: 'strip' | 'strip_video' | 'all' = 'strip'
  ) => {
    if (togglingKey || bulkBusy) return;
    setTogglingKey(`${sessionId}:preset`);
    try {
      const res = await updateBoothSessionPublicVisibility(sessionId, {
        isPublic,
        preset: isPublic ? preset : undefined,
        mode: 'replace',
      });
      syncUpdatedPublicGallery(sessionId, res.publicGallery);
      showToast(res.message || (isPublic ? 'Tampil di galeri publik.' : 'Sesi dijadikan privat.'));
    } catch (err: any) {
      showToast(err?.message || 'Gagal memperbarui visibilitas publik sesi.');
    } finally {
      setTogglingKey(null);
    }
  };

  const runChunkedBulkVisibility = async (
    targetIds: string[],
    isPublic: boolean,
    preset: 'strip' | 'strip_video' | 'all',
    progressLabel: string
  ) => {
    if (bulkBusy || togglingKey || targetIds.length === 0) return;
    setBulkBusy(true);
    bulkCancelRef.current = false;
    const chunkSize = isPublic && preset !== 'strip' ? 2 : 4;
    let processed = 0;
    let totalAdded = 0;
    let totalRemoved = 0;
    let errorCount = 0;
    let lastError = '';
    setBulkProgress({ done: 0, total: targetIds.length, label: progressLabel });

    try {
      for (let i = 0; i < targetIds.length; i += chunkSize) {
        if (bulkCancelRef.current) break;
        const batch = targetIds.slice(i, i + chunkSize);
        const res = await bulkUpdateBoothPublicVisibility(batch, isPublic, preset);
        const mapBySid = new Map(res.results.map((r) => [r.sessionId, r.publicGallery]));
        setHistory((prev) =>
          prev.map((h) => {
            const updated = mapBySid.get(h.sessionId);
            return updated ? { ...h, publicGallery: updated } : h;
          })
        );
        processed += res.updatedSessions;
        totalAdded += res.addedCount;
        totalRemoved += res.removedCount;
        if (res.errors?.length) {
          errorCount += res.errors.length;
          lastError = res.errors[0].error || lastError;
        }
        setBulkProgress({ done: Math.min(targetIds.length, i + batch.length), total: targetIds.length, label: progressLabel });
      }

      setSelectedSessionIds([]);
      if (bulkCancelRef.current) {
        showToast(
          isId
            ? `Dihentikan: ${processed} sesi telah diproses.`
            : `Stopped: ${processed} sessions processed.`
        );
      } else if (isPublic) {
        showToast(
          isId
            ? `Berhasil! ${processed} sesi dipublikasikan (+${totalAdded} aset ke Galeri Publik)${errorCount ? ` · ${errorCount} gagal (${lastError})` : ''}.`
            : `Done! ${processed} sessions published (+${totalAdded} assets)${errorCount ? ` · ${errorCount} failed` : ''}.`
        );
      } else {
        showToast(
          isId
            ? `${processed} sesi ditarik menjadi privat (${totalRemoved} file dihapus dari galeri publik).`
            : `${processed} sessions set to private (${totalRemoved} files removed).`
        );
      }
    } catch (err: any) {
      showToast(err?.message || (isId ? 'Gagal memperbarui visibilitas sesi.' : 'Failed to update sessions.'));
    } finally {
      setBulkBusy(false);
      setBulkProgress(null);
      bulkCancelRef.current = false;
    }
  };

  const handleBulkVisibility = async (isPublic: boolean, presetOverride?: 'strip' | 'strip_video' | 'all') => {
    if (selectedSessionIds.length === 0) return;
    const chosenPreset = presetOverride || bulkPreset;
    const label = isPublic
      ? chosenPreset === 'all'
        ? isId ? 'Mempublikasikan semua aset' : 'Publishing all assets'
        : isId ? 'Mempublikasikan sesi terpilih' : 'Publishing selected sessions'
      : isId ? 'Menarik sesi menjadi privat' : 'Setting sessions private';
    await runChunkedBulkVisibility(selectedSessionIds, isPublic, chosenPreset, label);
  };

  const openMassActionConfirm = (actionType: 'all_assets' | 'strip_video' | 'strip' | 'privatize_all') => {
    setBulkMenuOpen(false);
    if (actionType === 'privatize_all') {
      if (publicSessionIds.length === 0) {
        showToast(isId ? 'Semua sesi saat ini sudah berstatus privat.' : 'All sessions are already private.');
        return;
      }
      setConfirmMassAction({
        isPublic: false,
        preset: 'all',
        sessionIds: publicSessionIds,
        title: isId ? 'Tarik Semua Sesi Jadi Privat?' : 'Set All Public Sessions Private?',
        description: isId
          ? `${publicSessionIds.length} sesi photobooth yang sedang publik akan ditarik kembali dari galeri acara dan hanya dapat dibuka lewat struk QR.`
          : `${publicSessionIds.length} public sessions will be removed from the public gallery.`,
      });
      return;
    }

    if (allPublishableIds.length === 0) {
      showToast(isId ? 'Belum ada sesi dengan berkas siap publikasi.' : 'No publishable sessions available.');
      return;
    }

    if (actionType === 'all_assets') {
      setConfirmMassAction({
        isPublic: true,
        preset: 'all',
        sessionIds: allPublishableIds,
        title: isId ? 'Publikasikan Semua Aset Photobooth?' : 'Publish All Photobooth Assets?',
        description: isId
          ? `Seluruh ${allPublishableIds.length} sesi akan menampilkan Strip PNG, Video MP4, Boomerang, Foto Pose Satuan, dan Klip Live di tab Photobooth galeri acara (memungkinkan fitur Video, Satuan + Overlay, Photocard 4R & Story 9:16 untuk semua sesi). Proses berjalan bertahap per batch.`
          : `All ${allPublishableIds.length} sessions will publish Strip PNG, Video MP4, Boomerang, Individual Poses, and Live Clips to the public Photobooth tab.`,
      });
    } else if (actionType === 'strip_video') {
      setConfirmMassAction({
        isPublic: true,
        preset: 'strip_video',
        sessionIds: allPublishableIds,
        title: isId ? 'Publikasikan Strip + Video Semua Sesi?' : 'Publish Strip + Video for All Sessions?',
        description: isId
          ? `Seluruh ${allPublishableIds.length} sesi akan memublikasikan Strip Final, Video Strip MP4, dan Boomerang ke tab Photobooth publik.`
          : `All ${allPublishableIds.length} sessions will publish Strip PNG, Video MP4, and Boomerang.`,
      });
    } else {
      setConfirmMassAction({
        isPublic: true,
        preset: 'strip',
        sessionIds: allPublishableIds,
        title: isId ? 'Publikasikan Strip PNG Semua Sesi?' : 'Publish Strip PNG for All Sessions?',
        description: isId
          ? `Seluruh ${allPublishableIds.length} sesi akan memublikasikan hasil Strip PNG ke tab Photobooth publik (Photocard 4R & Story 9:16 langsung aktif).`
          : `All ${allPublishableIds.length} sessions will publish Strip PNG to the public Photobooth tab.`,
      });
    }
  };

  const handleReprint = async (sessionId: string) => {
    if (reprintBusyRef.current) return;
    reprintBusyRef.current = true;
    setReprintingId(sessionId);
    setReprintMsg(null);
    try {
      const msg = await dispatchAdminSessionReprint(sessionId, settings?.printerName, isId);
      showToast(msg);
      await loadHistory();
    } catch (err: any) {
      showToast(err?.message || (isId ? 'Gagal mencetak ulang.' : 'Reprint failed.'));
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
        <div className="p-4 rounded-2xl border border-[#2B2B2B]/12 dark:border-white/12 bg-white dark:bg-[#1E1F22] text-[#1E2D4D] dark:text-[#E3E3E3] text-xs font-bold flex items-center gap-2 shadow-sm">
          <Sparkles className="w-4 h-4 text-[#D12730] dark:text-[#F28B82] shrink-0" />
          <span>{reprintMsg}</span>
        </div>
      )}

      {/* Search, Public Visibility Filter & Quick Link */}
      <div className="bg-white dark:bg-[#1E1F22] p-4 rounded-2xl border border-[#2B2B2B]/12 dark:border-white/12 shadow-sm space-y-3">
        <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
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
                className={`px-3 py-1.5 rounded-xl border border-[#2B2B2B]/12 dark:border-white/12 text-xs font-black transition-all cursor-pointer ${
                  claimFilter === key
                    ? 'bg-[#425D9A] text-white shadow-2xs'
                    : 'bg-[#FAF7F0] dark:bg-[#282A2E] text-[#1E2D4D] dark:text-[#E3E3E3] hover:bg-white dark:hover:bg-[#33363C]'
                }`}
              >
                {label}
              </button>
            ))}

            <span className="text-[#2B2B2B]/20 dark:text-white/20 hidden sm:inline">|</span>

            {([
              ['ALL', isId ? 'Semua Status' : 'All Visibility', null],
              ['PUBLIC', isId ? `Publik (${publicSummaryStats.publicSessions})` : `Public (${publicSummaryStats.publicSessions})`, 'pub'],
              ['PRIVATE', isId ? `Privat (${publicSummaryStats.privateReady})` : `Private (${publicSummaryStats.privateReady})`, 'priv'],
            ] as const).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setVisibilityFilter(key)}
                className={`px-3 py-1.5 rounded-xl border text-xs font-black transition-all inline-flex items-center gap-1.5 cursor-pointer ${
                  visibilityFilter === key
                    ? key === 'PUBLIC'
                      ? 'bg-[#137333] text-white border-[#137333]'
                      : 'bg-[#1E2D4D] dark:bg-[#004A77] text-white border-[#1E2D4D] dark:border-[#8AB4F8]/30'
                    : 'bg-[#FAF7F0] dark:bg-[#282A2E] text-[#1E2D4D] dark:text-[#E3E3E3] border-[#2B2B2B]/12 dark:border-white/12 hover:bg-white dark:hover:bg-[#33363C]'
                }`}
              >
                {key === 'PUBLIC' && <Globe className="w-3 h-3" />}
                {key === 'PRIVATE' && <Lock className="w-3 h-3" />}
                <span>{label}</span>
              </button>
            ))}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <div className="relative flex-1 sm:w-64">
              <Search className="w-4 h-4 text-[#5C6573] dark:text-[#9AA0A6] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                id="sessions-search-input"
                name="sessionsSearch"
                type="text"
                aria-label={isId ? 'Cari sesi atau nama peserta' : 'Search sessions or guest names'}
                placeholder={isId ? 'Cari ID sesi, acara, atau nama…' : 'Search session ID, event, or name…'}
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                className="w-full pl-9 pr-3 py-2 bg-white dark:bg-[#282A2E] border border-[#2B2B2B]/12 dark:border-white/12 rounded-xl text-xs font-bold text-[#1E2D4D] dark:text-[#E3E3E3] placeholder:text-[#5C6573] dark:placeholder:text-[#9AA0A6] focus:outline-none focus:border-[#425D9A] dark:focus:border-[#8AB4F8]"
              />
            </div>
            <a
              href={`/events/${encodeURIComponent(publicSummaryStats.primarySlug)}?tab=photobooth`}
              target="_blank"
              rel="noreferrer"
              className="px-3.5 py-2 rounded-xl border border-[#137333]/30 dark:border-emerald-500/35 bg-[#E6F4EA] dark:bg-emerald-500/15 hover:bg-[#d7eedd] dark:hover:bg-emerald-500/25 text-[#137333] dark:text-emerald-300 text-xs font-black inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Globe className="w-3.5 h-3.5" />
              <span>
                {isId
                  ? `Galeri Publik (${publicSummaryStats.publicAssets} file)`
                  : `Public Gallery (${publicSummaryStats.publicAssets})`}
              </span>
              <ExternalLink className="w-3 h-3" />
            </a>

            {/* Quick Dropdown Menu: Publikasikan Semua Asset / Semua Sesi */}
            <div ref={bulkMenuRef} className="relative">
              <button
                type="button"
                disabled={bulkBusy || allPublishableIds.length === 0}
                onClick={() => setBulkMenuOpen((v) => !v)}
                aria-expanded={bulkMenuOpen}
                aria-haspopup="menu"
                className="px-3.5 py-2 rounded-xl bg-[#84254f] hover:bg-[#6b1d40] text-[#fff8dd] text-xs font-black inline-flex items-center gap-1.5 whitespace-nowrap shadow-xs cursor-pointer disabled:opacity-50"
              >
                <Layers className="w-3.5 h-3.5" />
                <span>{isId ? 'Publikasi Cepat' : 'Quick Publish'}</span>
                <ChevronDown className={`w-3.5 h-3.5 transition-transform ${bulkMenuOpen ? 'rotate-180' : ''}`} />
              </button>

              {bulkMenuOpen && (
                <div
                  role="menu"
                  className="absolute right-0 mt-2 w-72 sm:w-80 rounded-2xl bg-white dark:bg-[#1E1F22] border border-[#2B2B2B]/15 dark:border-white/15 shadow-2xl p-1.5 z-40 space-y-1"
                >
                  <div className="px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-[#5C6573] dark:text-[#9AA0A6]">
                    {isId ? `Aksi Massal (${allPublishableIds.length} Sesi Siap)` : `Bulk Actions (${allPublishableIds.length} Ready)`}
                  </div>
                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => openMassActionConfirm('all_assets')}
                    className="w-full text-left px-3 py-2.5 rounded-xl bg-[#FAF7F0] dark:bg-[#282A2E] hover:bg-[#E6F4EA] dark:hover:bg-emerald-500/20 border border-transparent hover:border-[#137333]/30 transition-colors cursor-pointer"
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-black text-[#1E2D4D] dark:text-[#E3E3E3]">
                      <span className="inline-flex items-center gap-1.5">
                        <Sparkles className="w-3.5 h-3.5 text-[#84254f] dark:text-[#F48FB1]" />
                        <span>{isId ? 'Publikasikan Semua Aset' : 'Publish All Assets'}</span>
                      </span>
                      <span className="px-1.5 py-0.5 rounded bg-[#137333] text-white text-[9.5px] font-black">LENGKAP</span>
                    </div>
                    <p className="text-[11px] text-[#5C6573] dark:text-[#9AA0A6] mt-0.5 leading-snug">
                      {isId
                        ? `Strip, Video MP4, Boomerang, Foto Satuan & Klip (${allPublishableIds.length} sesi)`
                        : `Strip, Video MP4, Boomerang, Poses & Clips (${allPublishableIds.length} sessions)`}
                    </p>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => openMassActionConfirm('strip_video')}
                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#FAF7F0] dark:hover:bg-[#282A2E] transition-colors cursor-pointer"
                  >
                    <div className="text-xs font-bold text-[#1E2D4D] dark:text-[#E3E3E3]">
                      {isId ? 'Publikasikan Strip + Video + Boomerang' : 'Publish Strip + Video + Boomerang'}
                    </div>
                    <p className="text-[10.5px] text-[#5C6573] dark:text-[#9AA0A6]">
                      {isId ? `Hasil utama tanpa pose satuan (${allPublishableIds.length} sesi)` : `Main outputs without raw takes`}
                    </p>
                  </button>

                  <button
                    type="button"
                    role="menuitem"
                    onClick={() => openMassActionConfirm('strip')}
                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-[#FAF7F0] dark:hover:bg-[#282A2E] transition-colors cursor-pointer"
                  >
                    <div className="text-xs font-bold text-[#1E2D4D] dark:text-[#E3E3E3]">
                      {isId ? 'Publikasikan Strip PNG Saja' : 'Publish Strip PNG Only'}
                    </div>
                    <p className="text-[10.5px] text-[#5C6573] dark:text-[#9AA0A6]">
                      {isId ? `Photostrip, Photocard 4R & Story 9:16 (${allPublishableIds.length} sesi)` : `Strip, 4R Photocard & 9:16 Story`}
                    </p>
                  </button>

                  <div className="my-1 border-t border-[#2B2B2B]/10 dark:border-white/10" />

                  <button
                    type="button"
                    role="menuitem"
                    disabled={publicSessionIds.length === 0}
                    onClick={() => openMassActionConfirm('privatize_all')}
                    className="w-full text-left px-3 py-2 rounded-xl hover:bg-red-50 dark:hover:bg-red-500/15 transition-colors cursor-pointer disabled:opacity-40 disabled:cursor-not-allowed"
                  >
                    <div className="flex items-center gap-1.5 text-xs font-black text-red-700 dark:text-red-400">
                      <Lock className="w-3.5 h-3.5" />
                      <span>{isId ? `Tarik Semua Jadi Privat (${publicSessionIds.length})` : `Privatize All (${publicSessionIds.length})`}</span>
                    </div>
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>

        {/* Live Progress Bar for Chunked Bulk Publish / Unpublish */}
        {bulkProgress && (
          <div className="pt-3 border-t border-[#2B2B2B]/10 dark:border-white/10 space-y-2 bg-[#FAF7F0] dark:bg-[#282A2E] -mx-1 px-3 py-2.5 rounded-xl border">
            <div className="flex items-center justify-between gap-2 text-xs font-black text-[#1E2D4D] dark:text-[#E3E3E3]">
              <span className="inline-flex items-center gap-1.5">
                <RefreshCw className="w-3.5 h-3.5 animate-spin text-[#84254f] dark:text-[#F48FB1]" />
                <span>{bulkProgress.label}… ({bulkProgress.done} / {bulkProgress.total} sesi)</span>
              </span>
              <button
                type="button"
                onClick={() => {
                  bulkCancelRef.current = true;
                }}
                className="px-2.5 py-1 rounded-lg bg-white dark:bg-[#1E1F22] border border-[#2B2B2B]/15 dark:border-white/15 text-[11px] font-bold text-red-700 dark:text-red-300 cursor-pointer"
              >
                {isId ? 'Hentikan' : 'Stop'}
              </button>
            </div>
            <div className="w-full h-2.5 rounded-full bg-[#2B2B2B]/10 dark:bg-white/10 overflow-hidden">
              <div
                className="h-full rounded-full bg-gradient-to-r from-[#84254f] via-[#425D9A] to-[#137333] transition-all duration-300"
                style={{ width: `${Math.max(4, Math.round((bulkProgress.done / bulkProgress.total) * 100))}%` }}
              />
            </div>
          </div>
        )}

        {/* Multi-Select Batch Publish / Unpublish Toolbar */}
        {selectedSessionIds.length > 0 && (
          <div className="pt-3 border-t border-[#2B2B2B]/10 dark:border-white/10 flex flex-wrap items-center justify-between gap-2.5 bg-[#FAF7F0] dark:bg-[#282A2E] -mx-1 px-3 py-2.5 rounded-xl border">
            <div className="flex flex-wrap items-center gap-2">
              <span className="px-2.5 py-1 rounded-lg bg-[#1E2D4D] dark:bg-[#004A77] text-white text-xs font-black">
                {selectedSessionIds.length} sesi dipilih
              </span>
              <label className="text-[11px] font-bold text-[#5C6573] dark:text-[#9AA0A6] flex items-center gap-1.5">
                <span>Aset publik:</span>
                <select
                  id="sessions-bulk-preset"
                  name="bulkPreset"
                  value={bulkPreset}
                  onChange={(e) => setBulkPreset(e.target.value as 'strip' | 'strip_video' | 'all')}
                  className="bg-white dark:bg-[#1E1F22] border border-[#2B2B2B]/15 dark:border-white/15 rounded-lg px-2 py-1 text-xs font-bold text-[#1E2D4D] dark:text-[#E3E3E3] cursor-pointer"
                >
                  <option value="strip">Strip PNG Saja</option>
                  <option value="strip_video">Strip + Video + Boomerang</option>
                  <option value="all">Semua (Strip + Pose + Video)</option>
                </select>
              </label>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void handleBulkVisibility(true)}
                className="px-3.5 py-1.5 rounded-xl bg-[#137333] hover:bg-[#0f5e29] text-white text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Globe className="w-3.5 h-3.5" />
                <span>{bulkBusy ? 'Memproses…' : 'Tampilkan di Galeri'}</span>
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => void handleBulkVisibility(false)}
                className="px-3.5 py-1.5 rounded-xl border border-red-300 dark:border-red-500/40 bg-white dark:bg-[#1E1F22] hover:bg-red-50 dark:hover:bg-red-500/20 text-red-700 dark:text-red-300 text-xs font-black inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Tarik ke Privat</span>
              </button>
              <button
                type="button"
                disabled={bulkBusy}
                onClick={() => setSelectedSessionIds([])}
                className="px-2.5 py-1.5 rounded-xl text-xs font-bold text-[#5C6573] dark:text-[#9AA0A6] hover:text-[#1E2D4D] dark:hover:text-white cursor-pointer"
              >
                Batal
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Mobile Cards (< md) */}
      <div className="md:hidden space-y-3">
        {selectableFilteredIds.length > 0 && (
          <div className="flex items-center justify-between px-1">
            <button
              type="button"
              onClick={toggleSelectAllFiltered}
              className="text-xs font-black text-[#1E2D4D] dark:text-[#E3E3E3] inline-flex items-center gap-1.5 cursor-pointer"
            >
              {allSelectableChecked ? (
                <CheckSquare className="w-4 h-4 text-[#137333] dark:text-emerald-400" />
              ) : (
                <Square className="w-4 h-4 text-[#5C6573] dark:text-[#9AA0A6]" />
              )}
              <span>{allSelectableChecked ? 'Batal Pilih Semua' : `Pilih Semua (${selectableFilteredIds.length})`}</span>
            </button>
            <span className="text-[11px] font-mono text-[#5C6573] dark:text-[#9AA0A6]">{filtered.length} sesi</span>
          </div>
        )}

        {loading ? (
          <div className="p-8 text-center text-xs font-bold text-[#5C6573] dark:text-[#9AA0A6] bg-white dark:bg-[#1E1F22] rounded-2xl border border-[#2B2B2B]/12 dark:border-white/12">
            {isId ? 'Memuat riwayat sesi…' : 'Loading sessions…'}
          </div>
        ) : filtered.length === 0 ? (
          <div className="p-8 text-center text-xs font-bold text-[#5C6573] dark:text-[#9AA0A6] bg-white dark:bg-[#1E1F22] rounded-2xl border border-[#2B2B2B]/12 dark:border-white/12">
            {isId ? 'Tidak ada sesi yang cocok.' : 'No matching sessions.'}
          </div>
        ) : (
          filtered.map((item) => {
            const hasFiles = getSessionPublishableCount(item) > 0;
            const isChecked = selectedSessionIds.includes(item.sessionId);
            const isPub = Boolean(item.publicGallery?.isPublic);
            const isRowBusy = togglingKey === `${item.sessionId}:preset` || bulkBusy;
            return (
              <div
                key={item.id}
                className={`bg-white dark:bg-[#1E1F22] rounded-2xl border p-4 shadow-sm space-y-3 ${
                  isChecked ? 'border-[#137333] dark:border-emerald-400 ring-2 ring-[#137333]/20' : 'border-[#2B2B2B]/12 dark:border-white/12'
                }`}
              >
                <div className="flex items-start gap-3">
                  {hasFiles && (
                    <button
                      type="button"
                      onClick={() => toggleSelectSession(item.sessionId)}
                      aria-label={`Pilih sesi ${item.sessionId}`}
                      className="mt-1 shrink-0 text-[#5C6573] dark:text-[#9AA0A6] hover:text-[#137333] dark:hover:text-emerald-400 cursor-pointer"
                    >
                      {isChecked ? (
                        <CheckSquare className="w-5 h-5 text-[#137333] dark:text-emerald-400" />
                      ) : (
                        <Square className="w-5 h-5" />
                      )}
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => setPreviewItem(item)}
                    className="w-14 h-20 rounded-lg border border-[#2B2B2B]/15 dark:border-white/15 bg-[#FAF7F0] dark:bg-[#282A2E] overflow-hidden shrink-0 flex items-center justify-center cursor-pointer"
                    title={isId ? 'Lihat hasil foto' : 'View results'}
                  >
                    {item.thumbnailUrl ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={item.thumbnailUrl} alt="" className="w-full h-full object-cover" />
                    ) : (
                      <ImageIcon className="w-5 h-5 text-[#5C6573] dark:text-[#9AA0A6]" />
                    )}
                  </button>
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center justify-between gap-1.5">
                      <p className="text-sm font-black text-[#1E2D4D] dark:text-[#E3E3E3] truncate">{item.event.title}</p>
                      <span
                        className={`px-2 py-0.5 rounded-full text-[10px] font-black shrink-0 ${
                          item.isUnlocked
                            ? 'bg-emerald-100 text-emerald-800 border border-emerald-400 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/35'
                            : 'bg-gray-100 text-gray-700 border border-gray-300 dark:bg-white/10 dark:text-[#9AA0A6] dark:border-white/15'
                        }`}
                      >
                        {item.isUnlocked ? 'Data Terisi' : 'Belum Dibuka'}
                      </span>
                    </div>
                    <p className="text-[11px] font-bold text-[#5C6573] dark:text-[#9AA0A6]">
                      {new Date(item.createdAt).toLocaleString('id-ID', {
                        dateStyle: 'medium',
                        timeStyle: 'short',
                      })}
                    </p>
                    <p className="text-[11px] font-mono text-[#5C6573] dark:text-[#9AA0A6] mt-0.5 truncate">
                      {item.layout} · {item.style}
                    </p>
                    {item.lead?.name && (
                      <p className="text-xs font-black text-[#1E2D4D] dark:text-[#E3E3E3] mt-0.5 truncate">
                        {item.lead.name}
                      </p>
                    )}
                  </div>
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[#2B2B2B]/8 dark:border-white/10">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-black text-[#1E2D4D] dark:text-[#E3E3E3] flex items-center gap-1">
                      <Camera className="w-3.5 h-3.5 text-[#D12730] dark:text-[#F28B82]" />
                      <span>{item.printCount}x</span>
                    </span>
                    {hasFiles ? (
                      <div className="flex flex-wrap items-center gap-1.5">
                        <button
                          type="button"
                          disabled={isRowBusy}
                          onClick={() => void handleApplyPreset(item.sessionId, !isPub, 'all')}
                          className={`px-2.5 py-1 rounded-full text-[10.5px] font-black border inline-flex items-center gap-1 cursor-pointer disabled:opacity-50 ${
                            isPub
                              ? 'bg-[#E6F4EA] dark:bg-emerald-500/20 text-[#137333] dark:text-emerald-300 border-[#137333]/30 dark:border-emerald-500/35'
                              : 'bg-[#FAF7F0] dark:bg-[#282A2E] text-[#137333] dark:text-emerald-300 border-[#137333]/30 dark:border-emerald-500/35'
                          }`}
                        >
                          {isPub ? <Globe className="w-3 h-3" /> : <Sparkles className="w-3 h-3" />}
                          <span>
                            {isRowBusy
                              ? '…'
                              : isPub
                              ? `Publik (${item.publicGallery?.publishedCount}) · Tarik`
                              : '+ Semua Aset'}
                          </span>
                        </button>
                      </div>
                    ) : (
                      <span className="text-[10.5px] text-[#5C6573]/70 dark:text-[#9AA0A6]">Belum ada berkas</span>
                    )}
                  </div>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setPreviewItem(item)}
                      className="px-3 py-1.5 rounded-xl border border-[#5b1c39] bg-[#84254f] hover:bg-[#6b1d40] text-[#fff8dd] font-black text-xs shadow-2xs flex items-center gap-1 cursor-pointer"
                    >
                      <Eye className="w-3.5 h-3.5" />
                      <span>{isId ? 'Lihat' : 'View'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleReprint(item.sessionId)}
                      disabled={reprintingId === item.sessionId}
                      className="px-3 py-1.5 rounded-xl border border-[#2B2B2B]/12 bg-[#FFD100] hover:bg-[#F2C600] text-[#1E2D4D] dark:text-[#1E2D4D] font-black text-xs shadow-2xs flex items-center gap-1 disabled:opacity-50 cursor-pointer"
                    >
                      <Printer className="w-3.5 h-3.5" />
                      <span>{reprintingId === item.sessionId ? '…' : 'Cetak'}</span>
                    </button>
                  </div>
                </div>
              </div>
            );
          })
        )}
      </div>

      {/* Desktop Table (>= md) */}
      <div className="hidden md:block bg-white dark:bg-[#1E1F22] rounded-2xl border border-[#2B2B2B]/12 dark:border-white/12 shadow-sm overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-xs text-left">
            <thead>
              <tr className="bg-[#f5c65f] dark:bg-[#282A2E] border-b border-[#2B2B2B]/10 dark:border-white/10 text-[11px] font-black uppercase text-[#1E2D4D] dark:text-[#F5C65F]">
                <th className="py-3.5 pl-4 pr-2 w-10">
                  <button
                    type="button"
                    onClick={toggleSelectAllFiltered}
                    disabled={selectableFilteredIds.length === 0}
                    aria-label="Pilih semua sesi yang memiliki hasil foto"
                    title="Pilih semua sesi"
                    className="flex items-center justify-center cursor-pointer disabled:opacity-40"
                  >
                    {allSelectableChecked ? (
                      <CheckSquare className="w-4 h-4 text-[#137333] dark:text-emerald-400" />
                    ) : (
                      <Square className="w-4 h-4 text-[#1E2D4D] dark:text-[#F5C65F]" />
                    )}
                  </button>
                </th>
                <th className="py-3.5 px-3">{isId ? 'Hasil' : 'Preview'}</th>
                <th className="py-3.5 px-3">{isId ? 'Waktu' : 'Date & Time'}</th>
                <th className="py-3.5 px-3">{isId ? 'Acara & Format' : 'Event & Format'}</th>
                <th className="py-3.5 px-3">{isId ? 'Peserta / Klaim' : 'Participant / Claim'}</th>
                <th className="py-3.5 px-3">{isId ? 'Galeri Publik' : 'Public Gallery'}</th>
                <th className="py-3.5 px-3 text-center">{isId ? 'Cetak' : 'Prints'}</th>
                <th className="py-3.5 px-4 text-right">{isId ? 'Aksi' : 'Action'}</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#233958]/10 dark:divide-white/10 font-bold">
              {loading ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[#5C6573] dark:text-[#9AA0A6]">
                    {isId ? 'Memuat riwayat sesi…' : 'Loading sessions…'}
                  </td>
                </tr>
              ) : filtered.length === 0 ? (
                <tr>
                  <td colSpan={8} className="py-10 text-center text-[#5C6573] dark:text-[#9AA0A6]">
                    {isId ? 'Tidak ada sesi yang cocok dengan filter.' : 'No sessions match filter.'}
                  </td>
                </tr>
              ) : (
                filtered.map((item) => {
                  const hasFiles = getSessionPublishableCount(item) > 0;
                  const isChecked = selectedSessionIds.includes(item.sessionId);
                  const isPub = Boolean(item.publicGallery?.isPublic);
                  const isRowBusy = togglingKey === `${item.sessionId}:preset` || bulkBusy;
                  return (
                    <tr
                      key={item.id}
                      className={`transition-colors ${
                        isChecked
                          ? 'bg-[#E6F4EA]/55 dark:bg-emerald-500/15'
                          : 'hover:bg-[#FAF7F0]/60 dark:hover:bg-[#282A2E]/70'
                      }`}
                    >
                      <td className="py-2.5 pl-4 pr-2">
                        <button
                          type="button"
                          disabled={!hasFiles}
                          onClick={() => toggleSelectSession(item.sessionId)}
                          aria-label={`Pilih sesi ${item.sessionId}`}
                          className="flex items-center justify-center cursor-pointer disabled:opacity-25 disabled:cursor-not-allowed"
                        >
                          {isChecked ? (
                            <CheckSquare className="w-4 h-4 text-[#137333] dark:text-emerald-400" />
                          ) : (
                            <Square className="w-4 h-4 text-[#5C6573] dark:text-[#9AA0A6]" />
                          )}
                        </button>
                      </td>
                      <td className="py-2.5 px-3">
                        <button
                          type="button"
                          onClick={() => setPreviewItem(item)}
                          className="group relative w-12 h-16 rounded-lg border border-[#2B2B2B]/15 dark:border-white/15 bg-[#FAF7F0] dark:bg-[#282A2E] overflow-hidden flex items-center justify-center cursor-pointer hover:ring-2 hover:ring-[#84254f]"
                          title={isId ? 'Klik untuk melihat & pilih aset sesi' : 'Click to inspect & select assets'}
                        >
                          {item.thumbnailUrl ? (
                            // eslint-disable-next-line @next/next/no-img-element
                            <img
                              src={item.thumbnailUrl}
                              alt=""
                              className="w-full h-full object-cover group-hover:scale-105 transition-transform"
                            />
                          ) : (
                            <ImageIcon className="w-4 h-4 text-[#5C6573] dark:text-[#9AA0A6]" />
                          )}
                        </button>
                      </td>
                      <td className="py-3.5 px-3 text-[#5C6573] dark:text-[#9AA0A6] whitespace-nowrap">
                        {new Date(item.createdAt).toLocaleString('id-ID', {
                          dateStyle: 'short',
                          timeStyle: 'short',
                        })}
                      </td>
                      <td className="py-3.5 px-3">
                        <p className="text-[#1E2D4D] dark:text-[#E3E3E3] font-black">{item.event.title}</p>
                        <p className="text-[11px] text-[#5C6573] dark:text-[#9AA0A6] font-mono">
                          {item.layout} · {item.style}
                        </p>
                        <p className="text-[10px] text-[#5C6573]/75 dark:text-[#9AA0A6]/75 font-mono truncate max-w-[200px]">
                          {item.sessionId}
                        </p>
                      </td>
                      <td className="py-3.5 px-3">
                        <span
                          className={`inline-block px-2.5 py-0.5 rounded-full text-[10px] font-black ${
                            item.isUnlocked
                              ? 'bg-emerald-100 text-emerald-800 border border-emerald-300 dark:bg-emerald-500/20 dark:text-emerald-300 dark:border-emerald-500/35'
                              : 'bg-gray-100 text-gray-600 border border-gray-300 dark:bg-white/10 dark:text-[#9AA0A6] dark:border-white/15'
                          }`}
                        >
                          {item.isUnlocked ? 'Data Terisi' : 'Belum Dibuka'}
                        </span>
                        {item.lead?.name && (
                          <p className="text-[11px] text-[#1E2D4D] dark:text-[#E3E3E3] mt-1">{item.lead.name}</p>
                        )}
                      </td>
                      <td className="py-3.5 px-3 whitespace-nowrap">
                        {!hasFiles ? (
                          <span className="text-[10.5px] font-mono text-[#5C6573]/60 dark:text-[#9AA0A6]/60">—</span>
                        ) : isPub ? (
                          <div className="flex flex-col items-start gap-1">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#E6F4EA] dark:bg-emerald-500/20 text-[#137333] dark:text-emerald-300 border border-[#137333]/30 dark:border-emerald-500/35 text-[10.5px] font-black">
                              <Globe className="w-3 h-3" />
                              <span>Publik · {item.publicGallery?.publishedCount}/{getSessionPublishableCount(item)} file</span>
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                              {(item.publicGallery?.publishedCount || 0) < getSessionPublishableCount(item) && (
                                <>
                                  <button
                                    type="button"
                                    disabled={isRowBusy}
                                    onClick={() => void handleApplyPreset(item.sessionId, true, 'all')}
                                    className="text-[#84254f] dark:text-[#F48FB1] hover:underline font-black cursor-pointer disabled:opacity-50"
                                  >
                                    {isRowBusy ? '…' : '+ Semua Aset'}
                                  </button>
                                  <span className="text-[#5C6573]/40 dark:text-white/25">·</span>
                                </>
                              )}
                              <button
                                type="button"
                                onClick={() => setPreviewItem(item)}
                                className="text-[#425D9A] dark:text-[#8AB4F8] hover:underline font-black cursor-pointer"
                              >
                                Pilih aset
                              </button>
                              <span className="text-[#5C6573]/40 dark:text-white/25">·</span>
                              <button
                                type="button"
                                disabled={isRowBusy}
                                onClick={() => void handleApplyPreset(item.sessionId, false)}
                                className="text-red-700 dark:text-red-400 hover:underline font-black cursor-pointer disabled:opacity-50"
                              >
                                {isRowBusy ? '…' : 'Privatkan'}
                              </button>
                            </div>
                          </div>
                        ) : (
                          <div className="flex flex-col items-start gap-1">
                            <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-gray-100 dark:bg-white/10 text-gray-600 dark:text-[#C4C7C5] border border-gray-300 dark:border-white/15 text-[10.5px] font-black">
                              <Lock className="w-3 h-3" />
                              <span>Privat ({getSessionPublishableCount(item)} aset)</span>
                            </span>
                            <div className="flex flex-wrap items-center gap-1.5 text-[10.5px]">
                              <button
                                type="button"
                                disabled={isRowBusy}
                                onClick={() => void handleApplyPreset(item.sessionId, true, 'all')}
                                className="text-[#84254f] dark:text-[#F48FB1] hover:underline font-black cursor-pointer disabled:opacity-50"
                              >
                                {isRowBusy ? 'Menyimpan…' : '+ Semua Aset'}
                              </button>
                              <span className="text-[#5C6573]/40 dark:text-white/25">·</span>
                              <button
                                type="button"
                                disabled={isRowBusy}
                                onClick={() => void handleApplyPreset(item.sessionId, true, 'strip')}
                                className="text-[#137333] dark:text-emerald-400 hover:underline font-black cursor-pointer disabled:opacity-50"
                              >
                                + Strip
                              </button>
                              <span className="text-[#5C6573]/40 dark:text-white/25">·</span>
                              <button
                                type="button"
                                onClick={() => setPreviewItem(item)}
                                className="text-[#425D9A] dark:text-[#8AB4F8] hover:underline font-black cursor-pointer"
                              >
                                Pilih
                              </button>
                            </div>
                          </div>
                        )}
                      </td>
                      <td className="py-3.5 px-3 text-center font-black text-[#1E2D4D] dark:text-[#E3E3E3]">
                        {item.printCount}x
                      </td>
                      <td className="py-3.5 px-4 text-right whitespace-nowrap">
                        <div className="inline-flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setPreviewItem(item)}
                            className="px-3.5 py-2 rounded-xl border border-[#5b1c39] bg-[#84254f] hover:bg-[#6b1d40] text-[#fff8dd] font-black text-[11px] shadow-2xs inline-flex items-center gap-1.5 cursor-pointer"
                          >
                            <Eye className="w-3.5 h-3.5" />
                            <span>{isId ? 'Lihat Hasil' : 'View Results'}</span>
                          </button>
                          <button
                            type="button"
                            onClick={() => void handleReprint(item.sessionId)}
                            disabled={reprintingId === item.sessionId}
                            className="px-3.5 py-2 rounded-xl border border-[#2B2B2B]/12 bg-[#FFD100] hover:bg-[#F2C600] text-[#1E2D4D] dark:text-[#1E2D4D] font-black text-[11px] shadow-2xs inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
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
                        </div>
                      </td>
                    </tr>
                  );
                })
              )}
            </tbody>
          </table>
        </div>
      </div>

      {/* Mass Action Confirmation Dialog */}
      {confirmMassAction && (
        <div
          role="dialog"
          aria-modal="true"
          aria-labelledby="mass-action-confirm-title"
          className="fixed inset-0 z-50 bg-[#1E2D4D]/65 backdrop-blur-sm flex items-center justify-center p-4"
          onClick={() => setConfirmMassAction(null)}
        >
          <div
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md bg-white dark:bg-[#1E1F22] rounded-3xl border border-[#2B2B2B]/15 dark:border-white/15 shadow-2xl overflow-hidden"
          >
            <div className="pp-palette-bar" aria-hidden="true" />
            <div className="p-6 space-y-4">
              <div className="flex items-start justify-between gap-3">
                <div>
                  <span className="text-[10px] font-black uppercase tracking-wider text-[#84254f] dark:text-[#F48FB1]">
                    Galeri Publik Photobooth
                  </span>
                  <h3 id="mass-action-confirm-title" className="font-display text-lg font-black text-[#1E2D4D] dark:text-[#E3E3E3] mt-0.5">
                    {confirmMassAction.title}
                  </h3>
                </div>
                <button
                  type="button"
                  onClick={() => setConfirmMassAction(null)}
                  className="p-1.5 rounded-xl bg-[#FAF7F0] dark:bg-[#282A2E] text-[#5C6573] dark:text-[#9AA0A6] cursor-pointer"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
              <p className="text-xs sm:text-sm text-[#5C6573] dark:text-[#C4C7C5] leading-relaxed">
                {confirmMassAction.description}
              </p>
              <div className="flex items-center justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setConfirmMassAction(null)}
                  className="px-4 py-2 rounded-xl border border-[#2B2B2B]/15 dark:border-white/15 bg-white dark:bg-[#282A2E] text-xs font-bold text-[#1E2D4D] dark:text-[#E3E3E3] cursor-pointer"
                >
                  {isId ? 'Batal' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const pending = confirmMassAction;
                    setConfirmMassAction(null);
                    void runChunkedBulkVisibility(
                      pending.sessionIds,
                      pending.isPublic,
                      pending.preset,
                      pending.isPublic ? (isId ? 'Mempublikasikan ke galeri' : 'Publishing to gallery') : (isId ? 'Menarik ke privat' : 'Privatizing')
                    );
                  }}
                  className={`px-4 py-2 rounded-xl text-xs font-black text-white shadow-xs cursor-pointer ${
                    confirmMassAction.isPublic
                      ? 'bg-[#137333] hover:bg-[#0f5e29]'
                      : 'bg-red-600 hover:bg-red-700'
                  }`}
                >
                  {confirmMassAction.isPublic
                    ? (isId ? 'Ya, Publikasikan' : 'Yes, Publish')
                    : (isId ? 'Ya, Tarik ke Privat' : 'Yes, Set Private')}
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Session Result Viewer Modal */}
      {previewItem && (
        <SessionPreviewModal
          item={previewItem}
          isId={isId}
          reprintingId={reprintingId}
          togglingKey={togglingKey}
          onClose={() => setPreviewItem(null)}
          onReprint={(sid) => void handleReprint(sid)}
          onToggleAsset={(sid, assetKey, nextPublic) => void handleToggleAsset(sid, assetKey, nextPublic)}
          onApplyPreset={(sid, isPub, preset) => void handleApplyPreset(sid, isPub, preset)}
        />
      )}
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
      titleId="Riwayat Sesi & Galeri Publik"
      titleEn="Sessions & Public Gallery"
      subtitleId="Lihat hasil foto/video bilik foto, pilih mana yang tampil di galeri publik, QR klaim, dan cetak ulang"
      subtitleEn="Inspect booth photos/videos, choose which sessions appear in public gallery, claim QR codes, and reprint"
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
