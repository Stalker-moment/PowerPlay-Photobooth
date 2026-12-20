'use client';

import { useLanguage } from './LanguageProvider';

import React, { useRef, useState, useEffect } from 'react';
import { X, Play, Clock, Sparkles, Download, Film, ExternalLink, HardDrive } from 'lucide-react';
import { MediaItem, API_BASE, formatTimestamp } from '../lib/api';

interface VideoModalProps {
  item: MediaItem | null;
  onClose: () => void;
}

export default function VideoModal({ item, onClose }: VideoModalProps) {
  const { t, language } = useLanguage();
  const isId = language === 'id';
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [activeTimestamp, setActiveTimestamp] = useState<number | null>(null);
  const [streamFailed, setStreamFailed] = useState(false);

  useEffect(() => {
    setStreamFailed(false);
    if (item && item.videoTimestamps && item.videoTimestamps.length > 0) {
      setActiveTimestamp(item.videoTimestamps[0]);
    } else {
      setActiveTimestamp(null);
    }
  }, [item]);

  useEffect(() => {
    if (!item) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [item, onClose]);

  if (!item) return null;

  const videoStreamUrl = item.previewUrl.startsWith('http')
    ? item.previewUrl
    : `${API_BASE}${item.previewUrl}`;
  const useDriveEmbed = Boolean(item.driveFileId && (item.originalPrunedAt || streamFailed));
  const driveEmbedUrl = item.driveFileId
    ? `https://drive.google.com/file/d/${encodeURIComponent(item.driveFileId)}/preview`
    : null;

  const handleJump = (ts: number) => {
    setActiveTimestamp(ts);
    if (!useDriveEmbed && videoRef.current) {
      videoRef.current.currentTime = ts;
      videoRef.current.play().catch(() => {});
    }
  };

  const handleLoadedMetadata = () => {
    if (videoRef.current && activeTimestamp !== null) {
      videoRef.current.currentTime = activeTimestamp;
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-ink/80 backdrop-blur-xs animate-in fade-in duration-150"
      onClick={onClose}
    >
      <div
        className="relative w-full max-w-4xl rounded-md bg-paper-pure border border-divider shadow-photo-lift overflow-hidden flex flex-col max-h-[90vh]"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div className="px-5 py-3.5 border-b border-divider flex items-center justify-between bg-paper gap-2">
          <div className="flex items-center gap-2.5">
            <div className="w-7 h-7 rounded-xs bg-ink text-paper flex items-center justify-center">
              <Film className="w-3.5 h-3.5 text-vermilion" />
            </div>
            <div>
              <h3 className="text-xs font-bold text-ink uppercase tracking-wider">
                {t("Event Video Playback")}
              </h3>
              <p className="editorial-caption text-[9px] text-ink-muted flex items-center gap-1">
                {useDriveEmbed ? (
                  <>
                    <HardDrive className="w-2.5 h-2.5 text-emerald-700" />
                    <span>{isId ? 'Google Drive HD Preview (Hemat Disk Server)' : 'Google Drive HD Preview'}</span>
                  </>
                ) : (
                  <span>{t("HTTP 206 Partial Stream")}</span>
                )}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2">
            {item.confidenceScore && (
              <span className="px-2 py-0.5 rounded-xs bg-ink/10 text-vermilion border border-vermilion/30 text-[10px] font-mono font-bold flex items-center gap-1">
                <Sparkles className="w-2.5 h-2.5" />
                <span>{item.confidenceScore}{t("% MATCH")}</span>
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              className="cam-icon-button p-1 rounded-xs text-ink-muted hover:text-ink hover:bg-paper-dark transition-colors ml-1"
              aria-label={t("Close video player")}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Video Player Box: Local HTTP 206 Stream OR Google Drive Embed Preview */}
        <div className="relative bg-black flex-1 min-h-[300px] flex items-center justify-center">
          {useDriveEmbed && driveEmbedUrl ? (
            <iframe
              src={driveEmbedUrl}
              title={`Event Video ${item.id}`}
              className="w-full h-[55vh] max-h-[60vh] border-0"
              allow="autoplay; fullscreen"
              allowFullScreen
            />
          ) : (
            <video
              ref={videoRef}
              src={videoStreamUrl}
              controls
              autoPlay
              playsInline
              onLoadedMetadata={handleLoadedMetadata}
              onError={() => {
                if (item.driveFileId) setStreamFailed(true);
              }}
              className="w-full max-h-[60vh] object-contain"
            />
          )}
        </div>

        {/* Timestamps Jump Panel */}
        <div className="p-4 bg-paper border-t border-divider">
          <div className="flex flex-wrap items-center justify-between gap-2 mb-2">
            <div className="flex items-center gap-1.5 text-xs text-ink font-bold">
              <Clock className="w-3.5 h-3.5 text-vermilion" />
              <span>{t("DETECTED APPEARANCES IN THIS VIDEO:")}</span>
            </div>
            <div className="flex items-center gap-3 flex-wrap">
              {item.driveUrl && (
                <a
                  href={item.driveUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="editorial-caption text-emerald-700 hover:text-emerald-900 font-bold flex items-center gap-1 transition-colors"
                >
                  <ExternalLink className="w-3 h-3" />
                  <span>FULL SIZE (DRIVE)</span>
                </a>
              )}
              {item.driveDownloadUrl ? (
                <a
                  href={item.driveDownloadUrl}
                  target="_blank"
                  rel="noreferrer"
                  className="editorial-caption text-vermilion hover:text-vermilion-deep font-bold flex items-center gap-1 transition-colors"
                >
                  <Download className="w-3 h-3" />
                  <span>{isId ? 'UNDUH HD' : 'DOWNLOAD HD'}</span>
                </a>
              ) : !useDriveEmbed ? (
                <a
                  href={videoStreamUrl}
                  download
                  target="_blank"
                  rel="noreferrer"
                  className="editorial-caption text-vermilion hover:text-vermilion-deep font-bold flex items-center gap-1 transition-colors"
                >
                  <Download className="w-3 h-3" />
                  <span>{t("DOWNLOAD VIDEO")}</span>
                </a>
              ) : null}
            </div>
          </div>

          {item.videoTimestamps && item.videoTimestamps.length > 0 ? (
            <div className="space-y-1.5">
              <div className="flex flex-wrap gap-1.5">
                {[...item.videoTimestamps].sort((a, b) => a - b).map((ts) => (
                  <button
                    key={ts}
                    type="button"
                    onClick={() => handleJump(ts)}
                    className={`px-2.5 py-1 rounded-xs text-xs font-mono font-bold flex items-center gap-1.5 transition-all ${
                      activeTimestamp === ts && !useDriveEmbed
                        ? 'bg-vermilion text-white shadow-xs'
                        : 'bg-paper-pure hover:bg-paper text-ink border border-divider'
                    }`}
                  >
                    <Play className="w-2.5 h-2.5 fill-current" />
                    <span>{formatTimestamp(ts)}</span>
                  </button>
                ))}
              </div>
              {useDriveEmbed && (
                <p className="text-[11px] text-ink-muted">
                  {isId
                    ? 'Geser pemutar Google Drive ke detik di atas untuk melihat kemunculan wajah Anda.'
                    : 'Seek the Google Drive player to the timestamps above to jump to your appearances.'}
                </p>
              )}
            </div>
          ) : (
            <p className="editorial-caption text-ink-muted">{t("No specific appearance timestamps indexed.")}</p>
          )}
        </div>
      </div>
    </div>
  );
}
