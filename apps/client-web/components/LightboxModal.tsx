'use client';

import { useLanguage } from './LanguageProvider';

import React from 'react';
import { X, Download, Sparkles, Image as ImageIcon } from 'lucide-react';
import { MediaItem, API_BASE } from '../lib/api';

interface LightboxModalProps {
  item: MediaItem | null;
  onClose: () => void;
}

export default function LightboxModal({ item, onClose }: LightboxModalProps) {
  const { t, language } = useLanguage();
  if (!item) return null;

  const imageUrl = item.previewUrl.startsWith('http')
    ? item.previewUrl
    : `${API_BASE}${item.previewUrl}`;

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
        <div className="w-full flex items-center justify-between pb-3 px-1 text-paper">
          <div className="flex items-center gap-2.5">
            <span className="w-7 h-7 rounded-xs bg-ink/80 text-paper flex items-center justify-center border border-divider/20">
              <ImageIcon className="w-3.5 h-3.5" />
            </span>
            <span className="editorial-caption text-paper font-bold text-xs">
              {t("EVENT PHOTO #")}{item.id}
            </span>
            {(typeof item.similarityScore === 'number' || typeof item.confidenceScore === 'number') && (
              <span
                className="ml-2 px-2 py-0.5 rounded-xs bg-[#5076AE] text-white font-mono text-[9px] font-bold flex items-center gap-1"
                title={t("Visual similarity score, not identity verification")}
              >
                <Sparkles className="w-2.5 h-2.5" />
                <span>{item.similarityScore ?? item.confidenceScore}{t("% similarity")}</span>
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            <a
              href={imageUrl}
              download={`event-photo-${item.id}.webp`}
              target="_blank"
              rel="noreferrer"
              className="btn-vermilion text-xs uppercase tracking-wider font-bold py-1.5 px-3"
            >
              <Download className="w-3 h-3" />
              <span>{t("Download")}</span>
            </a>
            <button
              onClick={onClose}
              className="p-1.5 rounded-xs bg-ink/60 hover:bg-ink text-paper border border-divider/20 transition-colors"
              aria-label={t("Close photo preview")}
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* High-Res Image Viewport */}
        <div className="relative rounded-xs overflow-hidden shadow-photo-lift bg-black border border-divider/20 max-h-[82vh] flex items-center justify-center">
          <img
            src={imageUrl}
            alt={`Event Photo ${item.id}`}
            className="max-h-[82vh] w-auto object-contain select-none"
          />
        </div>
      </div>
    </div>
  );
}
