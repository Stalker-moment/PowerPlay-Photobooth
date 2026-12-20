'use client';

import { useLanguage } from './LanguageProvider';

import React, { useEffect } from 'react';
import { X, Download, Sparkles, Image as ImageIcon, ExternalLink, HardDrive } from 'lucide-react';
import { MediaItem, API_BASE, getMediaOriginalDownloadUrl } from '../lib/api';

interface LightboxModalProps {
  item: MediaItem | null;
  onClose: () => void;
}

export default function LightboxModal({ item, onClose }: LightboxModalProps) {
  const { t, language } = useLanguage();
  const isId = language === 'id';

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const imageUrl = item.previewUrl.startsWith('http')
    ? item.previewUrl
    : `${API_BASE}${item.previewUrl}`;
  const hasDriveFullSize = Boolean(item.driveUrl);
  const isSyncingDrive = !hasDriveFullSize && (item.driveSyncStatus === 'PENDING' || item.driveSyncStatus === 'UPLOADING');

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-ink/85 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="relative max-w-5xl max-h-[95vh] w-full flex flex-col items-center"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Top Control Bar */}
        <div className="w-full flex flex-wrap items-center justify-between gap-2 pb-3 px-1 text-paper">
          <div className="flex items-center gap-2.5 flex-wrap">
            <span className="w-7 h-7 rounded-xs bg-ink/80 text-paper flex items-center justify-center border border-divider/20">
              <ImageIcon className="w-3.5 h-3.5" />
            </span>
            <span className="editorial-caption text-paper font-bold text-xs">
              {t("EVENT PHOTO #")}{item.id}
            </span>
            {(typeof item.similarityScore === 'number' || typeof item.confidenceScore === 'number') && (
              <span
                className="px-2 py-0.5 rounded-xs bg-[#5076AE] text-white font-mono text-[9px] font-bold flex items-center gap-1"
                title={t("Visual similarity score, not identity verification")}
              >
                <Sparkles className="w-2.5 h-2.5" />
                <span>{item.similarityScore ?? item.confidenceScore}{t("% similarity")}</span>
              </span>
            )}
            {hasDriveFullSize && (
              <span className="px-2 py-0.5 rounded-xs bg-emerald-700/90 text-white font-mono text-[9px] font-bold flex items-center gap-1">
                <HardDrive className="w-2.5 h-2.5" />
                <span>GOOGLE DRIVE HD</span>
              </span>
            )}
            {isSyncingDrive && (
              <span className="px-2 py-0.5 rounded-xs bg-amber-600/90 text-white font-mono text-[9px] font-bold">
                {isId ? 'SYNC DRIVE…' : 'SYNCING DRIVE…'}
              </span>
            )}
          </div>

          <div className="flex items-center gap-2 flex-wrap">
            {hasDriveFullSize ? (
              <>
                <a
                  href={item.driveUrl!}
                  target="_blank"
                  rel="noreferrer"
                  className="btn-vermilion text-xs uppercase tracking-wider font-bold py-1.5 px-3 flex items-center gap-1.5"
                  title={isId ? 'Buka & unduh foto resolusi penuh di Google Drive' : 'Open full-resolution photo on Google Drive'}
                >
                  <ExternalLink className="w-3.5 h-3.5" />
                  <span>{isId ? 'Full Size (Drive)' : 'Full Size (Drive)'}</span>
                </a>
                <a
                  href={item.driveDownloadUrl || getMediaOriginalDownloadUrl(item.id)}
                  target="_blank"
                  rel="noreferrer"
                  className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xs bg-ink/70 hover:bg-ink text-paper border border-divider/30 text-[11px] font-bold transition-colors"
                  title={isId ? 'Unduh langsung file resolusi asli' : 'Direct download full-resolution file'}
                >
                  <Download className="w-3 h-3" />
                  <span>{isId ? 'Unduh HD' : 'Download HD'}</span>
                </a>
              </>
            ) : (
              <a
                href={getMediaOriginalDownloadUrl(item.id)}
                className="btn-vermilion text-xs uppercase tracking-wider font-bold py-1.5 px-3"
                title={isId ? 'Unduh foto resolusi asli (Full Size)' : 'Download original full-resolution photo'}
              >
                <Download className="w-3 h-3" />
                <span>{isId ? 'Unduh Full-Size' : 'Download Full-Size'}</span>
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              className="cam-icon-button p-1.5 rounded-xs bg-ink/60 hover:bg-ink text-paper border border-divider/20 transition-colors"
              aria-label={t("Close photo preview")}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Preview Image Viewport (Fast WebP Preview served from server) */}
        <div className="relative rounded-xs overflow-hidden shadow-photo-lift bg-black border border-divider/20 max-h-[78vh] flex items-center justify-center">
          <img
            src={imageUrl}
            alt={`Event Photo ${item.id}`}
            className="max-h-[78vh] w-auto object-contain select-none"
          />
        </div>

        {hasDriveFullSize && (
          <p className="mt-2.5 text-[11px] text-paper/80 text-center">
            {isId
              ? 'Menampilkan pratinjau ringan dari server · Klik '
              : 'Showing fast lightweight preview · Click '}
            <a
              href={item.driveUrl!}
              target="_blank"
              rel="noreferrer"
              className="underline font-bold text-[#f7c65b] hover:text-white"
            >
              {isId ? 'Full Size (Drive)' : 'Full Size (Drive)'}
            </a>
            {isId ? ' untuk resolusi asli penuh.' : ' for full original resolution.'}
          </p>
        )}
      </div>
    </div>
  );
}
