'use client';

import React, { useEffect, useMemo, useRef, useState } from 'react';
import Link from 'next/link';
import {
  ArrowLeft,
  ArrowUpDown,
  Camera,
  Check,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  FileArchive,
  Film,
  Image as ImageIcon,
  Info,
  LayoutGrid,
  Palette,
  QrCode,
  RefreshCw,
  Search,
  Settings,
  Share2,
  Smartphone,
  Sparkles,
  X,
} from 'lucide-react';
import { useLanguage } from '../LanguageProvider';
import StudioLoader from '../StudioLoader';
import { trackGalleryEvent } from '../../lib/galleryAnalytics';
import { resolveFilterCss } from '../../lib/photobooth/designs';
import {
  STORY_TEMPLATES,
  StoryTemplateId,
  generatePowerPlayStoryPoster,
} from '../../lib/photobooth/storyTemplates';
import {
  PHOTOCARD_TEMPLATES,
  PhotocardTemplateId,
  generatePowerPlayPhotocard,
} from '../../lib/photobooth/photocardTemplates';
import {
  PHOTO_OVERLAYS,
  PhotoOverlayId,
  renderPhotoWithOverlay,
} from '../../lib/photobooth/photoOverlays';
import {
  EventItem,
  PublicBoothSessionItem,
  getEventPublicBoothSessions,
  recordEventMetric,
} from '../../lib/api';

function getDownloadUrl(url?: string | null): string {
  if (!url) return '#';
  if (url.startsWith('data:')) return url;
  return url.includes('?') ? `${url}&download=1` : `${url}?download=1`;
}

interface PublicPhotoboothGalleryProps {
  event: EventItem;
  accessKey?: string;
  selectedBoothKey?: string | null;
  onSelectBoothKey: (sessionKey: string | null) => void;
  userRole?: string | null;
  onCountChange?: (count: number) => void;
}

export default function PublicPhotoboothGallery({
  event,
  accessKey,
  selectedBoothKey,
  onSelectBoothKey,
  userRole,
  onCountChange,
}: PublicPhotoboothGalleryProps) {
  const { language } = useLanguage();
  const isId = language === 'id';

  const [sessions, setSessions] = useState<PublicBoothSessionItem[]>([]);
  const [loading, setLoading] = useState<boolean>(true);
  const [error, setError] = useState<string | null>(null);

  const [searchInput, setSearchInput] = useState('');
  const [layoutFilter, setLayoutFilter] = useState<string>('ALL');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest'>('newest');

  // Detail Studio state (matching QR Claim /c/[token])
  const [activeMediaTab, setActiveMediaTab] = useState<'animated' | 'strip' | 'takes' | 'photocard' | 'story'>('strip');
  const [animationFormat, setAnimationFormat] = useState<'video' | 'boomerang' | 'gif'>('video');
  const [filterMode, setFilterMode] = useState<'filtered' | 'original'>('filtered');

  const [activeTakeIndex, setActiveTakeIndex] = useState(0);
  const [activeOverlayId, setActiveOverlayId] = useState<PhotoOverlayId>('none');
  const [overlaidTakeUrl, setOverlaidTakeUrl] = useState<string | null>(null);
  const [overlayGenerating, setOverlayGenerating] = useState(false);

  const [photocardTemplateId, setPhotocardTemplateId] = useState<PhotocardTemplateId>('vintage-newspaper');
  const [photocardHeadline, setPhotocardHeadline] = useState('');
  const [photocardImageUrl, setPhotocardImageUrl] = useState<string | null>(null);
  const [photocardGenerating, setPhotocardGenerating] = useState(false);

  const [storyTemplateId, setStoryTemplateId] = useState<StoryTemplateId>('torn-paper');
  const [storyCustomTag, setStoryCustomTag] = useState('');
  const [storyImageUrl, setStoryImageUrl] = useState<string | null>(null);
  const [storyGenerating, setStoryGenerating] = useState(false);

  const [detailsOpen, setDetailsOpen] = useState(false);
  const [copiedCode, setCopiedCode] = useState(false);
  const [copiedLink, setCopiedLink] = useState(false);

  const onCountChangeRef = useRef(onCountChange);
  onCountChangeRef.current = onCountChange;
  const playedVideoKeysRef = useRef<Set<string>>(new Set());
  const lastSearchTrackedRef = useRef<string>('');
  const lastTabViewTrackedRef = useRef<string>('');

  const resolveSessionMediaId = (session: PublicBoothSessionItem | null, hint?: string): number | null => {
    if (!session?.assetMediaIds) return null;
    if (hint && typeof session.assetMediaIds[hint] === 'number') {
      return session.assetMediaIds[hint];
    }
    if (hint && (hint.startsWith('http://') || hint.startsWith('https://') || hint.startsWith('/'))) {
      const clean = hint.split('?')[0];
      const base = decodeURIComponent(clean.split('/').pop() || '');
      if (base) {
        if (typeof session.assetMediaIds[`raw:${base}`] === 'number') return session.assetMediaIds[`raw:${base}`];
        if (typeof session.assetMediaIds[`rawVideo:${base}`] === 'number') return session.assetMediaIds[`rawVideo:${base}`];
        const stemFiltered = base.replace(/(\.[a-z0-9]+)$/i, '_filtered$1');
        if (typeof session.assetMediaIds[`raw:${stemFiltered}`] === 'number') return session.assetMediaIds[`raw:${stemFiltered}`];
      }
    }
    if (typeof session.assetMediaIds.strip === 'number') return session.assetMediaIds.strip;
    const first = Object.values(session.assetMediaIds)[0];
    return typeof first === 'number' ? first : null;
  };

  useEffect(() => {
    trackGalleryEvent({
      eventSlug: event.slug,
      eventId: event.id,
      action: 'GALLERY_VIEW',
      metadata: {
        channel: 'photobooth',
        source: 'photobooth_tab',
        boothKey: selectedBoothKey || undefined,
      },
      dedupeWindowMs: 4000,
    });
  }, [event.slug, event.id, selectedBoothKey]);

  useEffect(() => {
    const q = searchInput.trim();
    if (!q || q.length < 2 || q === lastSearchTrackedRef.current) return;
    const timer = window.setTimeout(() => {
      lastSearchTrackedRef.current = q;
      trackGalleryEvent({
        eventSlug: event.slug,
        eventId: event.id,
        action: 'SEARCH_QUERY',
        metadata: { channel: 'photobooth', source: 'photobooth_tab', query: q },
        dedupeWindowMs: 1500,
      });
    }, 450);
    return () => window.clearTimeout(timer);
  }, [searchInput, event.slug, event.id]);

  useEffect(() => {
    const ctrl = new AbortController();
    setLoading(true);
    setError(null);
    getEventPublicBoothSessions(event.slug, {
      sort: sortBy,
      accessKey,
      signal: ctrl.signal,
    })
      .then((res) => {
        setSessions(res.sessions);
        onCountChangeRef.current?.(res.total);
      })
      .catch((err: any) => {
        if (err?.name === 'AbortError') return;
        setError(err?.message || (isId ? 'Gagal memuat galeri photobooth.' : 'Failed to load photobooth gallery.'));
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setLoading(false);
      });

    return () => ctrl.abort();
  }, [event.slug, sortBy, accessKey, isId]);

  const availableLayouts = useMemo(() => {
    const set = new Set<string>();
    sessions.forEach((s) => {
      if (s.layout) set.add(s.layout);
    });
    return Array.from(set);
  }, [sessions]);

  const filteredSessions = useMemo(() => {
    const q = searchInput.trim().toLowerCase();
    return sessions.filter((s) => {
      if (layoutFilter !== 'ALL' && s.layout !== layoutFilter) return false;
      if (!q) return true;
      return (
        s.title.toLowerCase().includes(q) ||
        s.style.toLowerCase().includes(q) ||
        s.layout.toLowerCase().includes(q) ||
        s.shortCode.toLowerCase().includes(q) ||
        s.sessionKey.toLowerCase().includes(q)
      );
    });
  }, [sessions, searchInput, layoutFilter]);

  const activeSessionIndex = useMemo(() => {
    if (!selectedBoothKey) return -1;
    return filteredSessions.findIndex((s) => s.sessionKey === selectedBoothKey);
  }, [filteredSessions, selectedBoothKey]);

  const activeSession = useMemo(() => {
    if (!selectedBoothKey) return null;
    return sessions.find((s) => s.sessionKey === selectedBoothKey) || null;
  }, [sessions, selectedBoothKey]);

  // Reset studio controls & track analytics whenever selected session changes
  useEffect(() => {
    if (!activeSession) return;
    setFilterMode('filtered');
    setActiveTakeIndex(0);
    setActiveOverlayId('none');
    setStoryCustomTag('');
    setPhotocardHeadline('');
    setDetailsOpen(false);

    if (activeSession.files.stripUrl) {
      setActiveMediaTab('strip');
    } else if (activeSession.files.webmUrl) {
      setAnimationFormat('video');
      setActiveMediaTab('animated');
    } else if (activeSession.files.boomerangUrl) {
      setAnimationFormat('boomerang');
      setActiveMediaTab('animated');
    } else if (activeSession.files.gifUrl) {
      setAnimationFormat('gif');
      setActiveMediaTab('animated');
    } else {
      setActiveMediaTab('takes');
    }

    playedVideoKeysRef.current.clear();

    trackGalleryEvent({
      eventSlug: event.slug,
      eventId: event.id,
      mediaId: resolveSessionMediaId(activeSession, 'strip'),
      action: 'MEDIA_VIEW',
      metadata: {
        channel: 'photobooth',
        source: 'photobooth_tab',
        sessionKey: activeSession.sessionKey,
        shortCode: activeSession.shortCode,
        style: activeSession.style,
        layout: activeSession.layout,
      },
      dedupeWindowMs: 1200,
    });
  }, [activeSession?.sessionKey, event.slug, event.id]);

  // Derived active file URLs (Filtered vs Original)
  const files = activeSession?.files;
  const hasOriginal = Boolean(
    files?.originalStripUrl ||
    files?.originalWebmUrl ||
    files?.originalGifUrl ||
    files?.originalBoomerangUrl ||
    (files?.rawStillsOriginal && files.rawStillsOriginal.length > 0)
  );

  const activeStripUrl =
    filterMode === 'original' && files?.originalStripUrl ? files.originalStripUrl : files?.stripUrl || null;
  const activeWebmUrl =
    filterMode === 'original' && files?.originalWebmUrl ? files.originalWebmUrl : files?.webmUrl || null;
  const activeBoomerangUrl =
    filterMode === 'original' && files?.originalBoomerangUrl
      ? files.originalBoomerangUrl
      : files?.boomerangUrl || null;
  const activeGifUrl =
    filterMode === 'original' && files?.originalGifUrl ? files.originalGifUrl : files?.gifUrl || null;
  const activeRawStills =
    filterMode === 'original' && files?.rawStillsOriginal && files.rawStillsOriginal.length > 0
      ? files.rawStillsOriginal
      : files?.rawStills || [];
  const activeRawVideos = files?.rawVideos || [];

  // Lazily render Story 9:16 poster
  useEffect(() => {
    if (!activeSession || activeMediaTab !== 'story' || !activeStripUrl) return;
    let cancelled = false;
    setStoryGenerating(true);
    const timer = window.setTimeout(() => {
      let dateText: string | undefined;
      try {
        const d = new Date(activeSession.createdAt || event.date);
        if (!isNaN(d.getTime())) {
          dateText = d.toLocaleDateString(isId ? 'id-ID' : 'en-GB', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          });
        }
      } catch {}

      generatePowerPlayStoryPoster({
        templateId: storyTemplateId,
        stripUrl: activeStripUrl,
        rawStills: activeRawStills,
        eventTitle: event.title,
        eventLocation: event.location || undefined,
        dateStr: dateText,
        customTag: storyCustomTag.trim() || undefined,
      })
        .then((url) => {
          if (!cancelled) {
            setStoryImageUrl(url);
            setStoryGenerating(false);
          }
        })
        .catch(() => {
          if (!cancelled) setStoryGenerating(false);
        });
    }, storyCustomTag ? 220 : 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeSession?.sessionKey, activeMediaTab, activeStripUrl, activeRawStills, storyTemplateId, storyCustomTag, event.title, event.location, event.date, isId]);

  // Lazily render Photocard 4R Art
  useEffect(() => {
    if (!activeSession || activeMediaTab !== 'photocard' || !activeStripUrl) return;
    let cancelled = false;
    setPhotocardGenerating(true);
    const timer = window.setTimeout(() => {
      let dateText: string | undefined;
      try {
        const d = new Date(activeSession.createdAt || event.date);
        if (!isNaN(d.getTime())) {
          dateText = d.toLocaleDateString(isId ? 'id-ID' : 'en-GB', {
            day: 'numeric',
            month: 'long',
            year: 'numeric',
          });
        }
      } catch {}

      generatePowerPlayPhotocard({
        templateId: photocardTemplateId,
        stripUrl: activeStripUrl,
        rawStills: activeRawStills,
        eventTitle: event.title,
        dateStr: dateText,
        customHeadline: photocardHeadline.trim() || undefined,
      })
        .then((url) => {
          if (!cancelled) {
            setPhotocardImageUrl(url);
            setPhotocardGenerating(false);
          }
        })
        .catch(() => {
          if (!cancelled) setPhotocardGenerating(false);
        });
    }, photocardHeadline ? 220 : 0);

    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [activeSession?.sessionKey, activeMediaTab, activeStripUrl, activeRawStills, photocardTemplateId, photocardHeadline, event.title, event.date, isId]);

  // Lazily composite live overlay in Satuan tab
  useEffect(() => {
    if (!activeSession || activeMediaTab !== 'takes' || activeRawStills.length === 0) return;
    const safeIdx = Math.min(activeTakeIndex, activeRawStills.length - 1);
    const currentPhoto = activeRawStills[safeIdx];
    if (!currentPhoto) return;

    if (activeOverlayId === 'none') {
      setOverlaidTakeUrl(currentPhoto);
      setOverlayGenerating(false);
      return;
    }

    let cancelled = false;
    setOverlayGenerating(true);
    renderPhotoWithOverlay(currentPhoto, activeOverlayId)
      .then((url) => {
        if (!cancelled) {
          setOverlaidTakeUrl(url);
          setOverlayGenerating(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOverlaidTakeUrl(currentPhoto);
          setOverlayGenerating(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeSession?.sessionKey, activeMediaTab, activeRawStills, activeTakeIndex, activeOverlayId]);

  const buildSessionUrl = (sessionKey: string) => {
    if (typeof window === 'undefined') return '';
    const params = new URLSearchParams();
    if (accessKey) params.set('accessKey', accessKey);
    params.set('tab', 'photobooth');
    params.set('booth', sessionKey);
    return `${window.location.origin}/events/${encodeURIComponent(event.slug)}?${params.toString()}`;
  };

  const trackDownload = (assetKind: string, mediaHint?: string) => {
    if (!activeSession) return;
    recordEventMetric(event.slug, 'DOWNLOAD', accessKey);
    const isZip = assetKind === 'zip_all';
    trackGalleryEvent({
      eventSlug: event.slug,
      eventId: event.id,
      mediaId: isZip ? resolveSessionMediaId(activeSession, 'strip') : resolveSessionMediaId(activeSession, mediaHint),
      action: isZip ? 'MEDIA_ZIP_DOWNLOAD' : 'MEDIA_DOWNLOAD',
      metadata: {
        channel: 'photobooth',
        source: 'photobooth_tab',
        sessionKey: activeSession.sessionKey,
        shortCode: activeSession.shortCode,
        style: activeSession.style,
        assetKind,
      },
    });
  };

  const trackStudioVideoPlay = (kind: string, srcUrl?: string | null) => {
    if (!activeSession || !srcUrl) return;
    const playKey = `${activeSession.sessionKey}:${kind}:${srcUrl}`;
    if (playedVideoKeysRef.current.has(playKey)) return;
    playedVideoKeysRef.current.add(playKey);
    const hint = kind === 'boomerang' ? 'boomerang' : kind === 'video_strip' ? 'video' : srcUrl;
    trackGalleryEvent({
      eventSlug: event.slug,
      eventId: event.id,
      mediaId: resolveSessionMediaId(activeSession, hint),
      action: 'MEDIA_VIDEO_PLAY',
      metadata: {
        channel: 'photobooth',
        source: 'photobooth_tab',
        sessionKey: activeSession.sessionKey,
        shortCode: activeSession.shortCode,
        style: activeSession.style,
        assetKind: kind,
      },
      dedupeWindowMs: 2500,
    });
  };

  const trackStudioEdit = (tool: string, value: string) => {
    if (!activeSession) return;
    trackGalleryEvent({
      eventSlug: event.slug,
      eventId: event.id,
      mediaId: resolveSessionMediaId(activeSession, 'strip'),
      action: 'BOOTH_STUDIO_EDIT',
      metadata: {
        channel: 'photobooth',
        source: 'photobooth_tab',
        sessionKey: activeSession.sessionKey,
        shortCode: activeSession.shortCode,
        style: activeSession.style,
        tool,
        value,
      },
      dedupeWindowMs: 400,
    });
  };

  const handleSelectStudioTab = (nextTab: 'animated' | 'strip' | 'takes' | 'photocard' | 'story') => {
    setActiveMediaTab(nextTab);
    if (!activeSession) return;
    const key = `${activeSession.sessionKey}:${nextTab}`;
    if (lastTabViewTrackedRef.current === key) return;
    lastTabViewTrackedRef.current = key;
    const hint = nextTab === 'animated' ? 'video' : nextTab === 'takes' ? activeSession.files.rawStills[0] : 'strip';
    trackGalleryEvent({
      eventSlug: event.slug,
      eventId: event.id,
      mediaId: resolveSessionMediaId(activeSession, hint),
      action: 'MEDIA_VIEW',
      metadata: {
        channel: 'photobooth',
        source: 'photobooth_tab',
        sessionKey: activeSession.sessionKey,
        shortCode: activeSession.shortCode,
        style: activeSession.style,
        studioTab: nextTab,
      },
      dedupeWindowMs: 800,
    });
  };

  const handleShareSession = async (target?: PublicBoothSessionItem | null) => {
    const item = target || activeSession;
    if (!item || typeof window === 'undefined') return;
    const shareUrl = buildSessionUrl(item.sessionKey);
    const shareText = isId
      ? `Lihat hasil photobooth (${item.title}) di ${event.title}!`
      : `Check out this photobooth session (${item.title}) from ${event.title}!`;

    trackGalleryEvent({
      eventSlug: event.slug,
      eventId: event.id,
      mediaId: resolveSessionMediaId(item, 'strip'),
      action: 'MEDIA_SHARE',
      metadata: {
        channel: 'photobooth',
        source: 'photobooth_tab',
        sessionKey: item.sessionKey,
        shortCode: item.shortCode,
        style: item.style,
      },
    });

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({ title: `${event.title} · Photobooth`, text: shareText, url: shareUrl });
        return;
      } catch {}
    }

    try {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedLink(true);
      setTimeout(() => setCopiedLink(false), 2200);
    } catch {
      const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(`${shareText}\n${shareUrl}`)}`;
      window.open(waUrl, '_blank', 'noopener,noreferrer');
    }
  };

  const handleShareDataUrl = async (dataUrl: string | null, fileName: string, label: string) => {
    if (!dataUrl) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        const res = await fetch(dataUrl);
        const blob = await res.blob();
        const file = new File([blob], fileName, { type: 'image/jpeg' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: `${event.title} · ${label}`,
            text: `PowerPlay 3.0 · CAM. Photobooth`,
            files: [file],
          });
          return;
        }
      }
    } catch {}
    void handleShareSession();
  };

  const handleCopyCode = async (code: string) => {
    try {
      await navigator.clipboard.writeText(code);
      setCopiedCode(true);
      if (activeSession) {
        trackGalleryEvent({
          eventSlug: event.slug,
          eventId: event.id,
          mediaId: resolveSessionMediaId(activeSession, 'strip'),
          action: 'MEDIA_COPY_LINK',
          metadata: {
            channel: 'photobooth',
            source: 'photobooth_tab',
            sessionKey: activeSession.sessionKey,
            shortCode: activeSession.shortCode,
            copyTarget: 'short_code',
          },
        });
      }
      setTimeout(() => setCopiedCode(false), 2000);
    } catch {}
  };

  if (loading) {
    return (
      <div className="py-12">
        <StudioLoader
          variant="section"
          compact
          label={isId ? 'Memuat galeri photobooth…' : 'Loading photobooth gallery…'}
        />
      </div>
    );
  }

  if (error) {
    return (
      <div className="rounded-2xl border border-red-200 dark:border-red-500/30 bg-red-50 dark:bg-red-500/10 p-6 text-center space-y-3">
        <p className="text-sm font-semibold text-red-700 dark:text-red-300">{error}</p>
        <button
          type="button"
          onClick={() => window.location.reload()}
          className="px-4 py-2 rounded-xl bg-[#425D9A] text-white text-xs font-bold cursor-pointer"
        >
          {isId ? 'Muat Ulang' : 'Retry'}
        </button>
      </div>
    );
  }

  // DETAIL STUDIO VIEW (Mirroring QR Code Claim /c/[token] Experience!)
  if (activeSession) {
    const formattedDate = (() => {
      try {
        return new Date(activeSession.createdAt).toLocaleString(isId ? 'id-ID' : 'en-GB', {
          day: 'numeric',
          month: 'short',
          year: 'numeric',
          hour: '2-digit',
          minute: '2-digit',
        });
      } catch {
        return '';
      }
    })();

    const hasVideoTab = Boolean(files?.webmUrl || files?.boomerangUrl || files?.gifUrl);
    const hasTakesTab = Boolean(
      (files?.rawStills && files.rawStills.length > 0) || (files?.rawVideos && files.rawVideos.length > 0)
    );

    return (
      <div className="space-y-5">
        {/* Top Navigation Bar back to Sessions Grid */}
        <div className="flex flex-wrap items-center justify-between gap-2.5 pb-3 border-b border-[#2B2B2B]/10 dark:border-white/10">
          <button
            type="button"
            onClick={() => onSelectBoothKey(null)}
            className="inline-flex items-center gap-2 px-3.5 py-2 rounded-xl border border-[#2B2B2B]/12 dark:border-white/15 bg-[#FAF7F0] dark:bg-[#282A2E] hover:bg-[#EFECE4] dark:hover:bg-[#33363C] text-xs font-bold text-[#1E2D4D] dark:text-[#E3E3E3] transition-colors cursor-pointer"
          >
            <ArrowLeft className="w-4 h-4" />
            <span>{isId ? 'Semua Sesi Photobooth' : 'All Photobooth Sessions'}</span>
          </button>

          {filteredSessions.length > 1 && activeSessionIndex >= 0 && (
            <div className="inline-flex items-center gap-1.5">
              <button
                type="button"
                disabled={activeSessionIndex <= 0}
                onClick={() => onSelectBoothKey(filteredSessions[activeSessionIndex - 1].sessionKey)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#2B2B2B]/12 dark:border-white/15 bg-white dark:bg-[#282A2E] text-xs font-semibold text-[#1E2D4D] dark:text-[#E3E3E3] disabled:opacity-40 cursor-pointer"
              >
                <ChevronLeft className="w-3.5 h-3.5" />
                <span className="hidden sm:inline">{isId ? 'Sebelumnya' : 'Prev'}</span>
              </button>
              <span className="text-[11px] font-mono font-bold px-2 text-[#5F6368] dark:text-[#9AA0A6]">
                {activeSessionIndex + 1} / {filteredSessions.length}
              </span>
              <button
                type="button"
                disabled={activeSessionIndex >= filteredSessions.length - 1}
                onClick={() => onSelectBoothKey(filteredSessions[activeSessionIndex + 1].sessionKey)}
                className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg border border-[#2B2B2B]/12 dark:border-white/15 bg-white dark:bg-[#282A2E] text-xs font-semibold text-[#1E2D4D] dark:text-[#E3E3E3] disabled:opacity-40 cursor-pointer"
              >
                <span className="hidden sm:inline">{isId ? 'Berikutnya' : 'Next'}</span>
                <ChevronRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>

        {/* Master Unlocked-style Photobooth Studio Card */}
        <section className="bg-white dark:bg-[#1E1F22] rounded-3xl border border-[#2B2B2B]/10 dark:border-white/12 shadow-[0_18px_40px_-22px_rgba(24,34,52,0.14)] dark:shadow-[0_18px_40px_-22px_rgba(0,0,0,0.65)] overflow-hidden">
          <div className="pp-palette-bar" aria-hidden="true" />

          {/* Royal Indigo-Purple Header Banner (matches QR Code Claim!) */}
          <div className="bg-gradient-to-br from-[#1E2D4D] via-[#344C82] to-[#5B2C6F] text-white p-5 sm:p-7 flex flex-col md:flex-row items-center justify-between gap-5 relative overflow-hidden">
            <div className="flex flex-col sm:flex-row items-center gap-4 text-center sm:text-left relative z-10 min-w-0">
              {activeSession.thumbnailUrl ? (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  src={activeSession.thumbnailUrl}
                  alt={activeSession.title}
                  className="w-16 h-20 sm:w-20 sm:h-24 rounded-2xl object-cover border border-white/25 shadow-md shrink-0 bg-black/20"
                />
              ) : (
                <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white/12 border border-white/20 flex items-center justify-center shrink-0">
                  <Camera className="w-8 h-8 text-[#FFD100]" />
                </div>
              )}

              <div className="min-w-0">
                <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-1.5">
                  <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#FFD100] text-[#1E2D4D] dark:text-[#1E2D4D] uppercase tracking-wider">
                    PowerPlay 3.0 · Booth
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-white/15 border border-white/25 text-white text-[10.5px] font-mono font-bold">
                    {activeSession.shortCode}
                  </span>
                  <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-emerald-500/25 border border-emerald-400/40 text-white text-[10.5px] font-semibold">
                    {isId ? 'Siap disimpan' : 'Ready to download'}
                  </span>
                </div>

                <h2 className="font-display text-xl sm:text-2xl font-extrabold text-white tracking-tight truncate">
                  {activeSession.title}
                </h2>

                <p className="text-xs text-white/80 mt-1 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                  <span>{activeSession.layout}</span>
                  {formattedDate && <span>• {formattedDate}</span>}
                  <span>• {activeSession.counts.total} {isId ? 'berkas publik' : 'public files'}</span>
                </p>
              </div>
            </div>

            <div className="w-full md:w-auto flex flex-col sm:flex-row items-center gap-2.5 shrink-0 relative z-10">
              <button
                type="button"
                onClick={() => void handleShareSession()}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-white/25 bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
              >
                {copiedLink ? <Check className="w-4 h-4 text-emerald-300" /> : <Share2 className="w-4 h-4 text-[#FFD100]" />}
                <span>{copiedLink ? (isId ? 'Link Tersalin!' : 'Copied!') : (isId ? 'Bagikan' : 'Share')}</span>
              </button>

              <a
                href={activeSession.downloadAllUrl}
                download
                onClick={() => trackDownload('zip_all')}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#FFD100] hover:bg-[#F2C600] text-[#1E2D4D] dark:text-[#1E2D4D] text-xs sm:text-sm font-bold shadow-xs transition-colors"
              >
                <FileArchive className="w-4 h-4" />
                <span>{isId ? 'Unduh Semua (ZIP)' : 'Download All (ZIP)'}</span>
              </a>
            </div>
          </div>

          {/* Media Feature Tabs & Workspace */}
          <div className="p-4 sm:p-6 space-y-5 bg-white dark:bg-[#1E1F22]">
            <div className="flex flex-col gap-3.5 pb-4 border-b border-[#2B2B2B]/10 dark:border-white/10">
              {/* Feature Tab Bar (Video, Photostrip, Satuan, Photocard 4R, Story 9:16) */}
              <div className="grid grid-cols-2 sm:flex sm:flex-wrap items-center gap-1.5 p-1.5 rounded-2xl bg-[#FAF7F0] dark:bg-[#282A2E] border border-[#2B2B2B]/10 dark:border-white/10">
                {hasVideoTab && (
                  <button
                    type="button"
                    onClick={() => handleSelectStudioTab('animated')}
                    className={`flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      activeMediaTab === 'animated'
                        ? 'bg-[#425D9A] text-white shadow-xs'
                        : 'text-[#5C6573] dark:text-[#9AA0A6] hover:text-[#1E2D4D] dark:hover:text-white hover:bg-white/70 dark:hover:bg-white/10'
                    }`}
                  >
                    <Film className="w-4 h-4" />
                    <span>Video</span>
                  </button>
                )}

                {files?.stripUrl && (
                  <button
                    type="button"
                    onClick={() => handleSelectStudioTab('strip')}
                    className={`flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      activeMediaTab === 'strip'
                        ? 'bg-[#425D9A] text-white shadow-xs'
                        : 'text-[#5C6573] dark:text-[#9AA0A6] hover:text-[#1E2D4D] dark:hover:text-white hover:bg-white/70 dark:hover:bg-white/10'
                    }`}
                  >
                    <ImageIcon className="w-4 h-4" />
                    <span>{isId ? 'Photostrip' : 'Photo Strip'}</span>
                  </button>
                )}

                {hasTakesTab && (
                  <button
                    type="button"
                    onClick={() => handleSelectStudioTab('takes')}
                    className={`flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      activeMediaTab === 'takes'
                        ? 'bg-[#425D9A] text-white shadow-xs'
                        : 'text-[#5C6573] dark:text-[#9AA0A6] hover:text-[#1E2D4D] dark:hover:text-white hover:bg-white/70 dark:hover:bg-white/10'
                    }`}
                  >
                    <Camera className="w-4 h-4" />
                    <span>
                      {isId ? 'Satuan' : 'Photos'} ({(files?.rawStills?.length || 0) + (files?.rawVideos?.length || 0)})
                    </span>
                  </button>
                )}

                {files?.stripUrl && (
                  <button
                    type="button"
                    onClick={() => handleSelectStudioTab('photocard')}
                    className={`flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      activeMediaTab === 'photocard'
                        ? 'bg-[#5B2C6F] text-white shadow-xs'
                        : 'text-[#5C6573] dark:text-[#9AA0A6] hover:text-[#1E2D4D] dark:hover:text-white hover:bg-white/70 dark:hover:bg-white/10'
                    }`}
                  >
                    <LayoutGrid className="w-4 h-4" />
                    <span>Photocard 4R</span>
                  </button>
                )}

                {files?.stripUrl && (
                  <button
                    type="button"
                    onClick={() => handleSelectStudioTab('story')}
                    className={`flex items-center justify-center gap-2 px-3.5 py-2 rounded-xl text-xs font-bold transition-colors cursor-pointer ${
                      activeMediaTab === 'story'
                        ? 'bg-[#D12730] text-white shadow-xs'
                        : 'text-[#5C6573] dark:text-[#9AA0A6] hover:text-[#1E2D4D] dark:hover:text-white hover:bg-white/70 dark:hover:bg-white/10'
                    }`}
                  >
                    <Smartphone className="w-4 h-4" />
                    <span>Story 9:16</span>
                  </button>
                )}
              </div>

              {/* Filter Mode & Primary Context Download Row */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                {hasOriginal ? (
                  <div className="inline-flex items-center gap-1 p-1 bg-[#FAF7F0] dark:bg-[#282A2E] rounded-xl border border-[#2B2B2B]/10 dark:border-white/10">
                    <button
                      type="button"
                      onClick={() => {
                        setFilterMode('filtered');
                        trackStudioEdit('filter_toggle', 'filtered');
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        filterMode === 'filtered'
                          ? 'bg-[#174C48] text-white'
                          : 'text-[#5C6573] dark:text-[#9AA0A6] hover:text-[#1E2D4D] dark:hover:text-white'
                      }`}
                    >
                      <Sparkles className="w-3.5 h-3.5" />
                      <span>{isId ? 'Dengan Filter' : 'Filtered'}</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFilterMode('original');
                        trackStudioEdit('filter_toggle', 'original');
                      }}
                      className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        filterMode === 'original'
                          ? 'bg-[#174C48] text-white'
                          : 'text-[#5C6573] dark:text-[#9AA0A6] hover:text-[#1E2D4D] dark:hover:text-white'
                      }`}
                    >
                      <Camera className="w-3.5 h-3.5" />
                      <span>Original</span>
                    </button>
                  </div>
                ) : (
                  <div />
                )}

                <div className="flex flex-wrap items-center gap-2">
                  {activeMediaTab === 'animated' && animationFormat === 'boomerang' && activeBoomerangUrl ? (
                    <a
                      href={getDownloadUrl(activeBoomerangUrl)}
                      download
                      onClick={() => trackDownload('boomerang', 'boomerang')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D12730] hover:bg-[#B81F28] text-white text-xs font-semibold transition-colors shadow-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isId ? 'Unduh Boomerang MP4' : 'Download Boomerang MP4'}</span>
                    </a>
                  ) : activeMediaTab === 'animated' && activeWebmUrl ? (
                    <a
                      href={getDownloadUrl(activeWebmUrl)}
                      download
                      onClick={() => trackDownload('video_strip', 'video')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D12730] hover:bg-[#B81F28] text-white text-xs font-semibold transition-colors shadow-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>{isId ? 'Unduh Video MP4' : 'Download Video MP4'}</span>
                    </a>
                  ) : null}

                  {activeMediaTab === 'animated' && animationFormat !== 'boomerang' && activeBoomerangUrl && (
                    <a
                      href={getDownloadUrl(activeBoomerangUrl)}
                      download
                      onClick={() => trackDownload('boomerang', 'boomerang')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#2B2B2B]/14 dark:border-white/15 bg-white dark:bg-[#282A2E] hover:bg-[#FAF7F0] dark:hover:bg-[#33363C] text-[#2B2B2B] dark:text-[#E3E3E3] text-xs font-semibold transition-colors"
                    >
                      <Download className="w-3.5 h-3.5 text-[#D12730] dark:text-[#F28B82]" />
                      <span>{isId ? 'Unduh Boomerang' : 'Download Boomerang'}</span>
                    </a>
                  )}

                  {activeMediaTab === 'animated' && activeGifUrl && (
                    <a
                      href={getDownloadUrl(activeGifUrl)}
                      download
                      onClick={() => trackDownload('gif', 'gif')}
                      className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#2B2B2B]/14 dark:border-white/15 bg-white dark:bg-[#282A2E] hover:bg-[#FAF7F0] dark:hover:bg-[#33363C] text-[#2B2B2B] dark:text-[#E3E3E3] text-xs font-semibold transition-colors"
                    >
                      <Download className="w-3.5 h-3.5 text-[#425D9A] dark:text-[#8AB4F8]" />
                      <span>{isId ? 'Unduh GIF' : 'Download GIF'}</span>
                    </a>
                  )}

                  {activeMediaTab === 'strip' && activeStripUrl && (
                    <a
                      href={getDownloadUrl(activeStripUrl)}
                      download
                      onClick={() => trackDownload('strip_png', 'strip')}
                      className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D12730] hover:bg-[#B81F28] text-white text-xs font-semibold transition-colors shadow-xs"
                    >
                      <Download className="w-3.5 h-3.5" />
                      <span>
                        {isId
                          ? `Unduh Foto Strip (${filterMode === 'original' ? 'Original' : 'Filter'})`
                          : `Download Strip (${filterMode})`}
                      </span>
                    </a>
                  )}
                </div>
              </div>
            </div>

            {/* TAB 1: ANIMATED VIDEO / BOOMERANG / GIF */}
            {activeMediaTab === 'animated' && hasVideoTab && (
              <div className="w-full bg-[#FAF7F0] dark:bg-[#282A2E] rounded-2xl p-5 sm:p-8 flex flex-col items-center justify-center min-h-[420px] border border-[#2B2B2B]/10 dark:border-white/10">
                <div className="mb-5 inline-flex flex-wrap items-center justify-center gap-1 p-1 rounded-xl border border-[#2B2B2B]/10 dark:border-white/10 bg-white dark:bg-[#1E1F22] shadow-2xs">
                  {activeWebmUrl && (
                    <button
                      type="button"
                      onClick={() => setAnimationFormat('video')}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        animationFormat === 'video'
                          ? 'bg-[#425D9A] text-white'
                          : 'text-[#5C6573] dark:text-[#9AA0A6] hover:text-[#1E2D4D] dark:hover:text-white'
                      }`}
                    >
                      Video Strip (MP4)
                    </button>
                  )}
                  {activeBoomerangUrl && (
                    <button
                      type="button"
                      onClick={() => setAnimationFormat('boomerang')}
                      className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        animationFormat === 'boomerang'
                          ? 'bg-[#D12730] text-white'
                          : 'text-[#5C6573] dark:text-[#9AA0A6] hover:text-[#1E2D4D] dark:hover:text-white'
                      }`}
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>Boomerang</span>
                    </button>
                  )}
                  {activeGifUrl && (
                    <button
                      type="button"
                      onClick={() => setAnimationFormat('gif')}
                      className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                        animationFormat === 'gif'
                          ? 'bg-[#425D9A] text-white'
                          : 'text-[#5C6573] dark:text-[#9AA0A6] hover:text-[#1E2D4D] dark:hover:text-white'
                      }`}
                    >
                      Animasi GIF
                    </button>
                  )}
                </div>

                <div className="relative max-h-[64vh] flex items-center justify-center">
                  {animationFormat === 'boomerang' && activeBoomerangUrl ? (
                    <video
                      key={activeBoomerangUrl}
                      src={activeBoomerangUrl}
                      autoPlay
                      loop
                      muted
                      playsInline
                      preload="metadata"
                      controls
                      onPlay={() => trackStudioVideoPlay('boomerang', activeBoomerangUrl)}
                      className="max-h-[60vh] w-auto max-w-full object-contain rounded-xl shadow-[0_20px_40px_-14px_rgba(24,34,52,0.35)]"
                    />
                  ) : animationFormat === 'video' && activeWebmUrl ? (
                    <video
                      key={activeWebmUrl}
                      src={activeWebmUrl}
                      autoPlay
                      loop
                      muted
                      playsInline
                      preload="metadata"
                      controls
                      onPlay={() => trackStudioVideoPlay('video_strip', activeWebmUrl)}
                      className="max-h-[60vh] w-auto max-w-full object-contain rounded-xl shadow-[0_20px_40px_-14px_rgba(24,34,52,0.35)]"
                    />
                  ) : activeGifUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      key={activeGifUrl}
                      src={activeGifUrl}
                      alt="Animated Live Strip"
                      className="max-h-[60vh] w-auto max-w-full object-contain rounded-xl shadow-[0_20px_40px_-14px_rgba(24,34,52,0.35)]"
                    />
                  ) : activeWebmUrl ? (
                    <video
                      key={activeWebmUrl}
                      src={activeWebmUrl}
                      autoPlay
                      loop
                      muted
                      playsInline
                      preload="metadata"
                      controls
                      onPlay={() => trackStudioVideoPlay('video_strip', activeWebmUrl)}
                      className="max-h-[60vh] w-auto max-w-full object-contain rounded-xl shadow-[0_20px_40px_-14px_rgba(24,34,52,0.35)]"
                    />
                  ) : null}
                </div>

                <p className="text-xs text-[#5C6573] dark:text-[#9AA0A6] mt-4 text-center">
                  {animationFormat === 'boomerang'
                    ? isId
                      ? 'Efek Boomerang bolak-balik cepat (MP4 H.264) siap langsung diputar di iPhone & Android.'
                      : 'Snappy ping-pong Boomerang MP4 ready to play & share on iOS and Android.'
                    : isId
                    ? 'Video animasi MP4 H.264 mulus siap diunduh dan dibagikan.'
                    : 'Smooth H.264 MP4 live motion strip ready for download and sharing.'}
                </p>
              </div>
            )}

            {/* TAB 2: PHOTOSTRIP PNG */}
            {activeMediaTab === 'strip' && activeStripUrl && (
              <div className="w-full bg-[#FAF7F0] dark:bg-[#282A2E] rounded-2xl p-5 sm:p-8 flex flex-col items-center justify-center min-h-[420px] border border-[#2B2B2B]/10 dark:border-white/10">
                <span className="mb-5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white dark:bg-[#1E1F22] border border-[#2B2B2B]/10 dark:border-white/10 text-[#425D9A] dark:text-[#8AB4F8] text-xs font-semibold shadow-2xs">
                  <Sparkles className="w-3.5 h-3.5 text-[#D12730] dark:text-[#F28B82]" />
                  <span>
                    {filterMode === 'original'
                      ? isId ? 'Warna Asli / Original' : 'Original Colors'
                      : isId ? 'Hasil Cetak Resmi (Filter)' : 'Official Framed Strip'}
                  </span>
                </span>

                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  key={activeStripUrl}
                  src={activeStripUrl}
                  crossOrigin="anonymous"
                  alt="Framed Photo Strip"
                  className="max-h-[62vh] w-auto max-w-full object-contain rounded-lg shadow-[0_20px_42px_-14px_rgba(24,34,52,0.32)]"
                />

                <p className="text-xs text-[#5C6573] dark:text-[#9AA0A6] mt-4 text-center">
                  {isId
                    ? 'Format cetak resolusi tinggi siap disimpan atau dibuat menjadi Photocard 4R & IG Story 9:16.'
                    : 'High-resolution print format ready for saving or turning into 4R Photocards & 9:16 Stories.'}
                </p>
              </div>
            )}

            {/* TAB 3: SATUAN (RAW TAKES CAROUSEL + LIVE OVERLAY + MOVING CLIPS) */}
            {activeMediaTab === 'takes' && hasTakesTab && (
              <div className="space-y-6">
                {activeRawStills.length > 0 && (() => {
                  const safeTakeIdx = Math.min(activeTakeIndex, activeRawStills.length - 1);
                  const currentRawSrc = activeRawStills[safeTakeIdx];
                  const displaySrc = overlaidTakeUrl || currentRawSrc;
                  const activeOverlayMeta = PHOTO_OVERLAYS.find((o) => o.id === activeOverlayId) || PHOTO_OVERLAYS[0];
                  return (
                    <div className="space-y-5">
                      <div className="bg-[#FAF7F0] dark:bg-[#282A2E] rounded-2xl border border-[#2B2B2B]/10 dark:border-white/10 p-4 sm:p-6 space-y-5">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div className="flex items-center gap-2.5">
                            <span className="w-2.5 h-2.5 rounded-full bg-[#E85B28]" aria-hidden="true" />
                            <h3 className="font-display text-sm sm:text-base font-extrabold text-[#1E2D4D] dark:text-[#E3E3E3]">
                              {isId ? 'Foto Satuan & Tambah Overlay' : 'Raw Photos & Live Overlays'}
                            </h3>
                            <span className="px-2.5 py-0.5 rounded-full bg-[#f5c65f] text-[#1E2D4D] dark:text-[#1E2D4D] text-[11px] font-mono font-bold whitespace-nowrap shrink-0">
                              {safeTakeIdx + 1} / {activeRawStills.length}
                            </span>
                          </div>
                          <span className="text-[11px] text-[#5C6573] dark:text-[#9AA0A6]">
                            {isId ? 'Pilih pose lalu coba bingkai overlay instan' : 'Browse poses & apply instant frame overlays'}
                          </span>
                        </div>

                        {/* Carousel Viewport */}
                        <div className="relative max-w-2xl mx-auto">
                          <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-[#141D33] border border-[#2B2B2B]/12 dark:border-white/10 shadow-md flex items-center justify-center">
                            {overlayGenerating ? (
                              <StudioLoader variant="dark" compact label={isId ? 'Memasang overlay…' : 'Applying overlay…'} />
                            ) : (
                              // eslint-disable-next-line @next/next/no-img-element
                              <img
                                key={`${safeTakeIdx}-${activeOverlayId}-${filterMode}`}
                                src={displaySrc}
                                crossOrigin="anonymous"
                                alt={`Pose ${safeTakeIdx + 1}`}
                                className="w-full h-full object-contain"
                              />
                            )}
                          </div>

                          {activeRawStills.length > 1 && (
                            <>
                              <button
                                type="button"
                                onClick={() =>
                                  setActiveTakeIndex((prev) => (prev - 1 + activeRawStills.length) % activeRawStills.length)
                                }
                                aria-label={isId ? 'Foto sebelumnya' : 'Previous photo'}
                                className="absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/95 hover:bg-white border border-[#2B2B2B]/15 text-[#1E2D4D] dark:text-[#1E2D4D] shadow-md flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
                              >
                                <ChevronLeft className="w-5 h-5" />
                              </button>
                              <button
                                type="button"
                                onClick={() => setActiveTakeIndex((prev) => (prev + 1) % activeRawStills.length)}
                                aria-label={isId ? 'Foto berikutnya' : 'Next photo'}
                                className="absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/95 hover:bg-white border border-[#2B2B2B]/15 text-[#1E2D4D] dark:text-[#1E2D4D] shadow-md flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
                              >
                                <ChevronRight className="w-5 h-5" />
                              </button>
                            </>
                          )}
                        </div>

                        {/* Live TAMBAH OVERLAY Picker Strip */}
                        <div className="max-w-2xl mx-auto space-y-2.5">
                          <div className="flex items-center justify-between text-xs">
                            <span className="font-bold uppercase tracking-wider text-[#1E2D4D] dark:text-[#E3E3E3] text-[11px]">
                              {isId ? 'TAMBAH OVERLAY' : 'ADD LIVE OVERLAY'}
                            </span>
                            <span className="text-[11px] font-semibold text-[#425D9A] dark:text-[#8AB4F8]">
                              {isId ? activeOverlayMeta.nameId : activeOverlayMeta.nameEn}
                            </span>
                          </div>

                          <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                            {PHOTO_OVERLAYS.map((ov) => {
                              const selected = activeOverlayId === ov.id;
                              return (
                                <button
                                  key={ov.id}
                                  type="button"
                                  onClick={() => {
                                    setActiveOverlayId(ov.id);
                                    if (ov.id !== 'none') trackStudioEdit('overlay', ov.id);
                                  }}
                                  className={`p-2 rounded-xl border text-center transition-all flex flex-col items-center gap-1.5 cursor-pointer ${
                                    selected
                                      ? 'bg-[#EEF2FA] dark:bg-[#004A77]/70 border-[#425D9A] dark:border-[#8AB4F8] ring-2 ring-[#425D9A]/20'
                                      : 'bg-white dark:bg-[#1E1F22] border-[#2B2B2B]/10 dark:border-white/10 hover:border-[#425D9A]/45'
                                  }`}
                                >
                                  <span
                                    className="w-full h-9 rounded-lg border-2 flex items-center justify-center text-[9px] font-mono font-bold"
                                    style={{
                                      backgroundColor: ov.previewBg,
                                      borderColor: ov.previewBorder,
                                      color: ov.previewAccent,
                                    }}
                                    aria-hidden="true"
                                  >
                                    {ov.id === 'none'
                                      ? 'RAW'
                                      : ov.id === 'camcorder-rec'
                                      ? '● REC'
                                      : ov.id === 'pink-hearts'
                                      ? '♥♥♥'
                                      : ov.id === 'yellow-sticker'
                                      ? '>///<'
                                      : ov.id === 'torn-cheese'
                                      ? 'cheese!'
                                      : 'PP 3.0'}
                                  </span>
                                  <span className="text-[10.5px] font-bold text-[#1E2D4D] dark:text-[#E3E3E3] leading-tight line-clamp-1">
                                    {isId ? ov.nameId : ov.nameEn}
                                  </span>
                                </button>
                              );
                            })}
                          </div>

                          <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
                            <a
                              href={activeOverlayId === 'none' ? getDownloadUrl(currentRawSrc) : displaySrc}
                              download={`powerplay-pose-${safeTakeIdx + 1}-${activeOverlayId}-${filterMode}.png`}
                              onClick={() => trackDownload(`raw_pose_${safeTakeIdx + 1}_${activeOverlayId}`, currentRawSrc)}
                              className="inline-flex items-center justify-center gap-2 h-11 px-6 rounded-xl bg-[#D12730] hover:bg-[#B81F28] text-white text-xs sm:text-sm font-bold shadow-xs transition-colors"
                            >
                              <Download className="w-4 h-4" />
                              <span>
                                {activeOverlayId === 'none'
                                  ? isId ? `Unduh Foto Pose #${safeTakeIdx + 1}` : `Download Pose #${safeTakeIdx + 1}`
                                  : isId
                                  ? `Unduh Pose #${safeTakeIdx + 1} (${activeOverlayMeta.nameId})`
                                  : `Download Pose #${safeTakeIdx + 1} (${activeOverlayMeta.nameEn})`}
                              </span>
                            </a>
                          </div>
                        </div>
                      </div>

                      {/* Thumbnail Selector Grid */}
                      <div>
                        <p className="text-xs font-bold text-[#5C6573] dark:text-[#9AA0A6] mb-2.5">
                          {isId ? 'Semua Pose Satuan (Klik untuk memilih)' : 'All Individual Poses (Click to select)'}
                        </p>
                        <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                          {activeRawStills.map((src, idx) => {
                            const isCurrent = idx === safeTakeIdx;
                            return (
                              <div
                                key={idx}
                                className={`group rounded-2xl border overflow-hidden bg-white dark:bg-[#282A2E] flex flex-col transition-all ${
                                  isCurrent
                                    ? 'border-[#425D9A] dark:border-[#8AB4F8] ring-2 ring-[#425D9A]/20 shadow-sm'
                                    : 'border-[#2B2B2B]/10 dark:border-white/10 hover:border-[#425D9A]/45'
                                }`}
                              >
                                <button
                                  type="button"
                                  onClick={() => setActiveTakeIndex(idx)}
                                  className="relative aspect-[4/3] w-full overflow-hidden bg-[#FAF7F0] dark:bg-[#1E1F22] cursor-pointer text-left"
                                >
                                  {/* eslint-disable-next-line @next/next/no-img-element */}
                                  <img
                                    src={src}
                                    crossOrigin="anonymous"
                                    alt={`Raw Photo ${idx + 1}`}
                                    className="w-full h-full object-cover transition-transform group-hover:scale-105 duration-200"
                                  />
                                  <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-[#1E2D4D]/85 text-white text-[10px] font-mono font-semibold">
                                    #{idx + 1}
                                  </span>
                                </button>
                                <div className="p-2.5 bg-white dark:bg-[#282A2E] flex items-center justify-between border-t border-[#2B2B2B]/8 dark:border-white/10">
                                  <span className="text-xs font-semibold text-[#1E2D4D] dark:text-[#E3E3E3]">Pose {idx + 1}</span>
                                  <a
                                    href={getDownloadUrl(src)}
                                    download={`raw-photo-${idx + 1}-${filterMode}.jpg`}
                                    onClick={() => trackDownload(`raw_pose_${idx + 1}`, src)}
                                    className="p-1.5 rounded-lg bg-[#FAF7F0] dark:bg-[#1E1F22] hover:bg-[#425D9A] text-[#425D9A] dark:text-[#8AB4F8] hover:text-white transition-colors"
                                    title={isId ? 'Unduh foto asli HD ini' : 'Download this HD pose'}
                                  >
                                    <Download className="w-3.5 h-3.5" />
                                  </a>
                                </div>
                              </div>
                            );
                          })}
                        </div>
                      </div>
                    </div>
                  );
                })()}

                {activeRawVideos.length > 0 && (
                  <div className="pt-4 border-t border-[#2B2B2B]/10 dark:border-white/10">
                    <h4 className="text-sm font-bold text-[#1E2D4D] dark:text-[#E3E3E3] mb-3 flex items-center gap-2">
                      <Film className="w-4 h-4 text-[#D12730] dark:text-[#F28B82]" />
                      <span>
                        {isId ? 'Klip Video Bergerak' : 'Moving Video Clips'} ({activeRawVideos.length})
                      </span>
                    </h4>
                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                      {activeRawVideos.map((videoSrc, idx) => (
                        <div
                          key={idx}
                          className="group rounded-2xl border border-[#2B2B2B]/10 dark:border-white/10 overflow-hidden bg-white dark:bg-[#282A2E] flex flex-col shadow-xs"
                        >
                          <div className="relative aspect-[4/3] w-full overflow-hidden bg-black/10">
                            <video
                              src={videoSrc}
                              autoPlay
                              loop
                              muted
                              playsInline
                              preload="metadata"
                              controls
                              onPlay={() => trackStudioVideoPlay(`raw_clip_${idx + 1}`, videoSrc)}
                              style={{
                                filter:
                                  filterMode === 'filtered' && activeSession.filterType
                                    ? resolveFilterCss(activeSession.filterType)
                                    : undefined,
                              }}
                              className="w-full h-full object-cover"
                            />
                          </div>
                          <div className="p-2.5 bg-white dark:bg-[#282A2E] flex items-center justify-between border-t border-[#2B2B2B]/8 dark:border-white/10">
                            <span className="text-xs font-semibold text-[#1E2D4D] dark:text-[#E3E3E3]">Klip {idx + 1}</span>
                            <a
                              href={getDownloadUrl(videoSrc)}
                              download
                              onClick={() => trackDownload(`raw_clip_${idx + 1}`, videoSrc)}
                              className="p-1.5 rounded-lg bg-[#FAF7F0] dark:bg-[#1E1F22] hover:bg-[#425D9A] text-[#425D9A] dark:text-[#8AB4F8] hover:text-white transition-colors"
                              title={isId ? 'Unduh klip video ini' : 'Download this video clip'}
                            >
                              <Download className="w-3.5 h-3.5" />
                            </a>
                          </div>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* TAB 4: 4R PHOTOCARD ART STUDIO */}
            {activeMediaTab === 'photocard' && activeStripUrl && (
              <div className="w-full bg-[#FAF7F0] dark:bg-[#282A2E] rounded-2xl p-4 sm:p-6 border border-[#2B2B2B]/10 dark:border-white/10">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
                  <div className="lg:col-span-5 lg:sticky lg:top-24 bg-gradient-to-b from-[#1D2B4E] to-[#3B2457] rounded-2xl p-5 sm:p-6 flex flex-col items-center justify-center border border-[#1E2D4D]/30 shadow-inner">
                    <div className="w-full max-w-[300px] sm:max-w-[330px] aspect-[2/3] rounded-2xl overflow-hidden relative bg-[#0E1526] ring-1 ring-white/15 shadow-[0_24px_54px_-12px_rgba(0,0,0,0.65)] flex items-center justify-center">
                      {photocardImageUrl && !photocardGenerating ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={`${photocardTemplateId}-${filterMode}`}
                          src={photocardImageUrl}
                          alt="Pratinjau Photocard Art 4R"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <StudioLoader
                          variant="dark"
                          compact
                          label={isId ? 'Menyusun Photocard 4R…' : 'Rendering 4R Photocard…'}
                        />
                      )}
                    </div>

                    <div className="mt-4 flex items-center gap-2 text-[11px] font-medium text-white/75">
                      <LayoutGrid className="w-3.5 h-3.5 text-[#FFD100]" />
                      <span>
                        {isId
                          ? '1200 × 1800 px (4R) · Siap cetak & simpan koleksi'
                          : '1200 × 1800 px (4R) · Print-ready collectible art'}
                      </span>
                    </div>
                  </div>

                  <div className="lg:col-span-7 bg-white dark:bg-[#1E1F22] rounded-2xl border border-[#2B2B2B]/10 dark:border-white/10 p-5 sm:p-6 shadow-2xs flex flex-col gap-5">
                    <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#2B2B2B]/8 dark:border-white/10">
                      <div>
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#5B2C6F] dark:text-[#D7AEFB] mb-1">
                          <Sparkles className="w-3.5 h-3.5 text-[#D12730] dark:text-[#F28B82]" />
                          <span>{isId ? 'Studio Photocard Art 4R' : '4R Photocard Art Studio'}</span>
                        </div>
                        <h3 className="font-display text-lg sm:text-xl font-extrabold text-[#1E2D4D] dark:text-[#E3E3E3] tracking-tight">
                          {isId ? 'Pilih Desain Photocard & Kolase 4R' : 'Choose 4R Photocard Art Style'}
                        </h3>
                        <p className="text-xs text-[#5C6573] dark:text-[#9AA0A6] mt-0.5">
                          {isId
                            ? 'Dari halaman koran vintage, Bento 5-foto, kartu musik, hingga photocard holografik.'
                            : 'From vintage newsprint and 5-photo bento to music cards and holo collectibles.'}
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-[#FAF7F0] dark:bg-[#282A2E] border border-[#2B2B2B]/10 dark:border-white/10 text-[11px] font-mono font-bold text-[#1E2D4D] dark:text-[#E3E3E3] shrink-0">
                        {PHOTOCARD_TEMPLATES.length} {isId ? 'Desain' : 'Designs'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                      {PHOTOCARD_TEMPLATES.map((tpl) => {
                        const active = photocardTemplateId === tpl.id;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => {
                              setPhotocardTemplateId(tpl.id);
                              trackStudioEdit('photocard_4r', tpl.id);
                            }}
                            className={`group p-3 rounded-xl border text-left transition-all flex items-start justify-between gap-3 cursor-pointer ${
                              active
                                ? 'bg-[#F4EEF8] dark:bg-[#5B2C6F]/35 border-[#5B2C6F] dark:border-[#D7AEFB] ring-2 ring-[#5B2C6F]/15 shadow-2xs'
                                : 'bg-white dark:bg-[#282A2E] border-[#2B2B2B]/10 dark:border-white/10 hover:border-[#5B2C6F]/45'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 mb-1">
                                <span
                                  className={`inline-block px-1.5 py-0.5 rounded text-[9.5px] font-bold uppercase tracking-wider ${
                                    active
                                      ? 'bg-[#5B2C6F] text-white'
                                      : 'bg-[#FAF7F0] dark:bg-[#1E1F22] text-[#5C6573] dark:text-[#9AA0A6] border border-[#2B2B2B]/8 dark:border-white/10'
                                  }`}
                                >
                                  {isId ? tpl.badgeId : tpl.badgeEn}
                                </span>
                                {active && <Check className="w-3.5 h-3.5 text-[#5B2C6F] dark:text-[#D7AEFB] shrink-0" />}
                              </div>
                              <span className="block text-xs sm:text-[13px] font-bold text-[#1E2D4D] dark:text-[#E3E3E3] truncate">
                                {isId ? tpl.nameId : tpl.nameEn}
                              </span>
                              <span className="block text-[11px] text-[#5C6573] dark:text-[#9AA0A6] mt-0.5 line-clamp-1">
                                {isId ? tpl.descId : tpl.descEn}
                              </span>
                            </div>
                            <div className="flex flex-col gap-1 shrink-0 pt-0.5" aria-hidden="true">
                              {tpl.swatches.map((hex, sIdx) => (
                                <span
                                  key={sIdx}
                                  className="w-3.5 h-3.5 rounded-full border border-black/15 shadow-2xs"
                                  style={{ backgroundColor: hex }}
                                />
                              ))}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="pt-1">
                      <label
                        htmlFor="public-photocard-headline"
                        className="block text-xs font-bold text-[#1E2D4D] dark:text-[#E3E3E3] mb-1.5"
                      >
                        {isId ? 'Judul / Headline Kustom Opsional' : 'Optional Custom Headline'}
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="public-photocard-headline"
                          name="publicPhotocardHeadline"
                          type="text"
                          maxLength={32}
                          value={photocardHeadline}
                          onChange={(e) => setPhotocardHeadline(e.target.value)}
                          placeholder={isId ? 'Misal: Best Crew 2026 atau Nama Geng' : 'e.g. Best Crew 2026'}
                          className="flex-1 h-10 px-3.5 rounded-xl bg-[#FAF7F0] dark:bg-[#282A2E] border border-[#2B2B2B]/12 dark:border-white/15 text-xs font-medium text-[#2B2B2B] dark:text-[#E3E3E3] placeholder-[#5C6573]/60 dark:placeholder-[#9AA0A6]/60 focus:outline-none focus:bg-white dark:focus:bg-[#1E1F22] focus:border-[#5B2C6F]"
                        />
                        {photocardHeadline && (
                          <button
                            type="button"
                            onClick={() => setPhotocardHeadline('')}
                            className="h-10 px-3 rounded-xl border border-[#2B2B2B]/12 dark:border-white/15 bg-white dark:bg-[#282A2E] text-xs font-semibold text-[#5C6573] dark:text-[#9AA0A6] cursor-pointer"
                          >
                            {isId ? 'Reset' : 'Clear'}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#2B2B2B]/8 dark:border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      <a
                        href={photocardImageUrl || '#'}
                        download={`powerplay-photocard-4r-${photocardTemplateId}-${filterMode}.jpg`}
                        onClick={() => trackDownload(`photocard_${photocardTemplateId}`)}
                        aria-disabled={!photocardImageUrl || photocardGenerating}
                        className={`flex-1 inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-[#5B2C6F] hover:bg-[#472059] text-white text-sm font-bold shadow-xs transition-colors ${
                          !photocardImageUrl || photocardGenerating ? 'opacity-50 pointer-events-none' : ''
                        }`}
                      >
                        <Download className="w-4 h-4" />
                        <span>{isId ? 'Unduh Photocard 4R (HD)' : 'Download 4R Photocard (HD)'}</span>
                      </a>

                      <button
                        type="button"
                        onClick={() =>
                          void handleShareDataUrl(
                            photocardImageUrl,
                            `powerplay-photocard-${photocardTemplateId}.jpg`,
                            'Photocard 4R'
                          )
                        }
                        disabled={!photocardImageUrl || photocardGenerating}
                        className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl border border-[#2B2B2B]/14 dark:border-white/15 bg-white dark:bg-[#282A2E] hover:bg-[#FAF7F0] dark:hover:bg-[#33363C] text-[#1E2D4D] dark:text-[#E3E3E3] text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Share2 className="w-4 h-4 text-[#5B2C6F] dark:text-[#D7AEFB]" />
                        <span>{isId ? 'Bagikan' : 'Share'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* TAB 5: STORY 9:16 STUDIO */}
            {activeMediaTab === 'story' && activeStripUrl && (
              <div className="w-full bg-[#FAF7F0] dark:bg-[#282A2E] rounded-2xl p-4 sm:p-6 border border-[#2B2B2B]/10 dark:border-white/10">
                <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
                  <div className="lg:col-span-5 lg:sticky lg:top-24 bg-gradient-to-b from-[#17233D] to-[#11192D] rounded-2xl p-5 sm:p-6 flex flex-col items-center justify-center border border-[#1E2D4D]/30 shadow-inner">
                    <div className="w-full max-w-[290px] sm:max-w-[310px] aspect-[9/16] rounded-[26px] overflow-hidden relative bg-[#0E1526] ring-1 ring-white/15 shadow-[0_24px_54px_-12px_rgba(0,0,0,0.65)] flex items-center justify-center">
                      <div className="pointer-events-none absolute top-3 inset-x-3.5 z-10 flex gap-1.5 opacity-80" aria-hidden="true">
                        <span className="h-[2.5px] flex-1 rounded-full bg-white" />
                        <span className="h-[2.5px] flex-1 rounded-full bg-white/35" />
                        <span className="h-[2.5px] flex-1 rounded-full bg-white/35" />
                      </div>

                      {storyImageUrl && !storyGenerating ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img
                          key={`${storyTemplateId}-${filterMode}`}
                          src={storyImageUrl}
                          alt="Pratinjau Instagram Story 9:16"
                          className="w-full h-full object-cover"
                        />
                      ) : (
                        <StudioLoader
                          variant="dark"
                          compact
                          label={isId ? 'Menyusun Story…' : 'Rendering Story…'}
                        />
                      )}
                    </div>

                    <div className="mt-4 flex items-center gap-2 text-[11px] font-medium text-white/70">
                      <Smartphone className="w-3.5 h-3.5 text-[#FFD100]" />
                      <span>
                        {isId
                          ? '1080 × 1920 px · Langsung pas di IG Story & TikTok'
                          : '1080 × 1920 px · Ready for IG Story & TikTok'}
                      </span>
                    </div>
                  </div>

                  <div className="lg:col-span-7 bg-white dark:bg-[#1E1F22] rounded-2xl border border-[#2B2B2B]/10 dark:border-white/10 p-5 sm:p-6 shadow-2xs flex flex-col gap-5">
                    <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#2B2B2B]/8 dark:border-white/10">
                      <div>
                        <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#425D9A] dark:text-[#8AB4F8] mb-1">
                          <Palette className="w-3.5 h-3.5 text-[#D12730] dark:text-[#F28B82]" />
                          <span>{isId ? 'Studio Story 9:16' : '9:16 Story Studio'}</span>
                        </div>
                        <h3 className="font-display text-lg sm:text-xl font-extrabold text-[#1E2D4D] dark:text-[#E3E3E3] tracking-tight">
                          {isId ? 'Pilih Desain Poster Story' : 'Choose Your Story Layout'}
                        </h3>
                        <p className="text-xs text-[#5C6573] dark:text-[#9AA0A6] mt-0.5">
                          {isId
                            ? `Tersedia ${STORY_TEMPLATES.length} variasi desain siap unggah selaras dengan tema PowerPlay 3.0.`
                            : `${STORY_TEMPLATES.length} curated layouts tailored to PowerPlay 3.0 aesthetics.`}
                        </p>
                      </div>
                      <span className="px-2.5 py-1 rounded-full bg-[#FAF7F0] dark:bg-[#282A2E] border border-[#2B2B2B]/10 dark:border-white/10 text-[11px] font-mono font-bold text-[#1E2D4D] dark:text-[#E3E3E3] shrink-0">
                        {STORY_TEMPLATES.length} {isId ? 'Tema' : 'Themes'}
                      </span>
                    </div>

                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[430px] overflow-y-auto pr-1">
                      {STORY_TEMPLATES.map((tpl) => {
                        const active = storyTemplateId === tpl.id;
                        return (
                          <button
                            key={tpl.id}
                            type="button"
                            onClick={() => {
                              setStoryTemplateId(tpl.id);
                              trackStudioEdit('story_916', tpl.id);
                            }}
                            className={`group p-3 rounded-xl border text-left transition-all flex items-start justify-between gap-3 cursor-pointer ${
                              active
                                ? 'bg-[#EEF2FA] dark:bg-[#004A77]/65 border-[#425D9A] dark:border-[#8AB4F8] ring-2 ring-[#425D9A]/15 shadow-2xs'
                                : 'bg-white dark:bg-[#282A2E] border-[#2B2B2B]/10 dark:border-white/10 hover:border-[#425D9A]/45'
                            }`}
                          >
                            <div className="min-w-0 flex-1">
                              <div className="flex items-center gap-1.5 mb-1">
                                <span
                                  className={`inline-block px-1.5 py-0.5 rounded text-[9.5px] font-bold uppercase tracking-wider ${
                                    active
                                      ? 'bg-[#425D9A] text-white'
                                      : 'bg-[#FAF7F0] dark:bg-[#1E1F22] text-[#5C6573] dark:text-[#9AA0A6] border border-[#2B2B2B]/8 dark:border-white/10'
                                  }`}
                                >
                                  {isId ? tpl.badgeId : tpl.badgeEn}
                                </span>
                                {active && <Check className="w-3.5 h-3.5 text-[#425D9A] dark:text-[#8AB4F8] shrink-0" />}
                              </div>
                              <span className="block text-xs sm:text-[13px] font-bold text-[#1E2D4D] dark:text-[#E3E3E3] truncate">
                                {isId ? tpl.nameId : tpl.nameEn}
                              </span>
                              <span className="block text-[11px] text-[#5C6573] dark:text-[#9AA0A6] mt-0.5 line-clamp-1">
                                {isId ? tpl.descId : tpl.descEn}
                              </span>
                            </div>
                            <div className="flex flex-col gap-1 shrink-0 pt-0.5" aria-hidden="true">
                              {tpl.swatches.map((hex, sIdx) => (
                                <span
                                  key={sIdx}
                                  className="w-3.5 h-3.5 rounded-full border border-black/15 shadow-2xs"
                                  style={{ backgroundColor: hex }}
                                />
                              ))}
                            </div>
                          </button>
                        );
                      })}
                    </div>

                    <div className="pt-1">
                      <label
                        htmlFor="public-story-tag"
                        className="block text-xs font-bold text-[#1E2D4D] dark:text-[#E3E3E3] mb-1.5"
                      >
                        {isId ? 'Tag / Username Instagram Opsional' : 'Optional Instagram Handle / Tag'}
                      </label>
                      <div className="flex items-center gap-2">
                        <input
                          id="public-story-tag"
                          name="publicStoryTag"
                          type="text"
                          maxLength={28}
                          value={storyCustomTag}
                          onChange={(e) => setStoryCustomTag(e.target.value)}
                          placeholder={isId ? 'Misal: @namakamu atau #SeruBareng' : 'e.g. @yourhandle'}
                          className="flex-1 h-10 px-3.5 rounded-xl bg-[#FAF7F0] dark:bg-[#282A2E] border border-[#2B2B2B]/12 dark:border-white/15 text-xs font-medium text-[#2B2B2B] dark:text-[#E3E3E3] placeholder-[#5C6573]/60 dark:placeholder-[#9AA0A6]/60 focus:outline-none focus:bg-white dark:focus:bg-[#1E1F22] focus:border-[#425D9A]"
                        />
                        {storyCustomTag && (
                          <button
                            type="button"
                            onClick={() => setStoryCustomTag('')}
                            className="h-10 px-3 rounded-xl border border-[#2B2B2B]/12 dark:border-white/15 bg-white dark:bg-[#282A2E] text-xs font-semibold text-[#5C6573] dark:text-[#9AA0A6] cursor-pointer"
                          >
                            {isId ? 'Reset' : 'Clear'}
                          </button>
                        )}
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[#2B2B2B]/8 dark:border-white/10 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                      <a
                        href={storyImageUrl || '#'}
                        download={`powerplay-story-${storyTemplateId}-${filterMode}.jpg`}
                        onClick={() => trackDownload(`story_${storyTemplateId}`)}
                        aria-disabled={!storyImageUrl || storyGenerating}
                        className={`flex-1 inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-[#D12730] hover:bg-[#B81F28] text-white text-sm font-bold shadow-xs transition-colors ${
                          !storyImageUrl || storyGenerating ? 'opacity-50 pointer-events-none' : ''
                        }`}
                      >
                        <Download className="w-4 h-4" />
                        <span>{isId ? 'Unduh Story 9:16 (HD)' : 'Download 9:16 Story (HD)'}</span>
                      </a>

                      <button
                        type="button"
                        onClick={() =>
                          void handleShareDataUrl(storyImageUrl, `powerplay-story-${storyTemplateId}.jpg`, 'IG Story 9:16')
                        }
                        disabled={!storyImageUrl || storyGenerating}
                        className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl border border-[#2B2B2B]/14 dark:border-white/15 bg-white dark:bg-[#282A2E] hover:bg-[#FAF7F0] dark:hover:bg-[#33363C] text-[#1E2D4D] dark:text-[#E3E3E3] text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                      >
                        <Share2 className="w-4 h-4 text-[#425D9A] dark:text-[#8AB4F8]" />
                        <span>{isId ? 'Bagikan ke Sosmed' : 'Share to Social'}</span>
                      </button>
                    </div>
                  </div>
                </div>
              </div>
            )}

            {/* Utility Suite: Public Session Code + Media Summary Accordion */}
            <div className="pt-2 grid grid-cols-1 md:grid-cols-12 gap-3.5 items-start">
              <div className="md:col-span-5 rounded-2xl border border-[#FFD100]/50 dark:border-[#F5C65F]/30 bg-gradient-to-br from-[#FFF9E6] to-[#FAF4E0] dark:from-[#282A2E] dark:to-[#1E1F22] p-4 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <span className="text-[10px] font-extrabold uppercase tracking-wider text-[#5C6573] dark:text-[#9AA0A6] block">
                    {isId ? 'Kode Sesi Publik' : 'Public Session Code'}
                  </span>
                  <strong className="font-mono text-base font-black tracking-widest text-[#1E2D4D] dark:text-[#F5C65F]">
                    {activeSession.shortCode}
                  </strong>
                </div>
                <button
                  type="button"
                  onClick={() => void handleCopyCode(activeSession.shortCode)}
                  className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-white dark:bg-[#1E1F22] border border-[#2B2B2B]/12 dark:border-white/15 text-xs font-bold text-[#1E2D4D] dark:text-[#E3E3E3] cursor-pointer shrink-0"
                >
                  {copiedCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-[#425D9A] dark:text-[#8AB4F8]" />}
                  <span>{copiedCode ? (isId ? 'Tersalin' : 'Copied') : (isId ? 'Salin' : 'Copy')}</span>
                </button>
              </div>

              <div className="md:col-span-7 bg-white dark:bg-[#282A2E] rounded-2xl border border-[#2B2B2B]/10 dark:border-white/10 overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    const nextOpen = !detailsOpen;
                    setDetailsOpen(nextOpen);
                    if (nextOpen && activeSession) {
                      trackGalleryEvent({
                        eventSlug: event.slug,
                        eventId: event.id,
                        mediaId: resolveSessionMediaId(activeSession, 'strip'),
                        action: 'MEDIA_INFO_OPEN',
                        metadata: {
                          channel: 'photobooth',
                          source: 'photobooth_tab',
                          sessionKey: activeSession.sessionKey,
                          shortCode: activeSession.shortCode,
                        },
                      });
                    }
                  }}
                  aria-expanded={detailsOpen}
                  className="w-full px-4 py-3.5 flex items-center justify-between text-left hover:bg-[#FAF7F0]/60 dark:hover:bg-white/5 transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 text-xs font-bold text-[#1E2D4D] dark:text-[#E3E3E3]">
                    <Info className="w-4 h-4 text-[#425D9A] dark:text-[#8AB4F8]" />
                    <span>{isId ? 'Detail Media & Format Tersedia' : 'Media Details & Formats'}</span>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#5C6573] dark:text-[#9AA0A6] transition-transform duration-200 ${detailsOpen ? 'rotate-180' : ''}`}
                  />
                </button>

                {detailsOpen && (
                  <div className="px-4 pb-4 pt-2 border-t border-[#2B2B2B]/8 dark:border-white/10 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="p-2.5 rounded-xl bg-[#FAF7F0] dark:bg-[#1E1F22] border border-[#2B2B2B]/8 dark:border-white/10">
                      <span className="block text-[10px] font-mono uppercase text-[#5C6573] dark:text-[#9AA0A6]">
                        {isId ? 'Berkas Publik' : 'Published Assets'}
                      </span>
                      <strong className="text-[#1E2D4D] dark:text-[#E3E3E3] mt-0.5 block">
                        {activeSession.counts.photos} {isId ? 'Foto' : 'Photos'} · {activeSession.counts.videos + activeSession.counts.clips} Video/GIF
                      </strong>
                    </div>
                    <div className="p-2.5 rounded-xl bg-[#FAF7F0] dark:bg-[#1E1F22] border border-[#2B2B2B]/8 dark:border-white/10">
                      <span className="block text-[10px] font-mono uppercase text-[#5C6573] dark:text-[#9AA0A6]">
                        {isId ? 'Format Studio' : 'Studio Outputs'}
                      </span>
                      <strong className="text-[#1E2D4D] dark:text-[#E3E3E3] mt-0.5 block">
                        {[
                          files?.stripUrl ? 'Photostrip' : null,
                          files?.stripUrl ? 'Photocard 4R' : null,
                          files?.stripUrl ? 'Story 9:16' : null,
                          files?.webmUrl ? 'MP4' : null,
                          files?.boomerangUrl ? 'Boomerang' : null,
                          files?.rawStills?.length ? `${files.rawStills.length} Pose` : null,
                        ]
                          .filter(Boolean)
                          .join(' · ')}
                      </strong>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>
      </div>
    );
  }

  // GRID BROWSER VIEW OF PUBLISHED PHOTOBOOTH SESSIONS
  return (
    <div className="space-y-5">
      {/* Toolbar: Search + Layout Filter + Sort + Claim Private QR Link */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 max-w-full">
        <div className="flex flex-wrap items-center gap-2 flex-1 min-w-0">
          <div className="relative w-full sm:flex-1 sm:min-w-[200px] sm:max-w-sm">
            <Search size={15} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#5F6368] dark:text-[#9AA0A6] pointer-events-none" />
            <input
              id="booth-gallery-search"
              name="boothGallerySearch"
              type="text"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
              placeholder={isId ? 'Cari tema, gaya, atau kode (PP-…)…' : 'Search theme, style, or code…'}
              className="w-full pl-9 pr-8 py-2 rounded-full bg-[#FAF7F0] dark:bg-[#282A2E] border border-[#2B2B2B]/12 dark:border-white/12 text-xs font-medium text-[#1F1F1F] dark:text-[#E3E3E3] placeholder:text-[#5F6368] dark:placeholder:text-[#9AA0A6] focus:outline-none focus:border-[#84254F] dark:focus:border-[#8AB4F8]"
            />
            {searchInput && (
              <button
                type="button"
                aria-label="Hapus pencarian"
                onClick={() => setSearchInput('')}
                className="absolute right-2.5 top-1/2 -translate-y-1/2 text-[#5F6368] dark:text-[#9AA0A6] cursor-pointer"
              >
                <X size={13} />
              </button>
            )}
          </div>

          {availableLayouts.length > 1 && (
            <div className="flex flex-wrap items-center gap-1">
              <button
                type="button"
                onClick={() => setLayoutFilter('ALL')}
                className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
                  layoutFilter === 'ALL'
                    ? 'bg-[#84254F] text-white border-[#84254F]'
                    : 'bg-white dark:bg-[#282A2E] text-[#444746] dark:text-[#C4C7C5] border-[#2B2B2B]/12 dark:border-white/12'
                }`}
              >
                {isId ? 'Semua Format' : 'All'}
              </button>
              {availableLayouts.map((ly) => (
                <button
                  key={ly}
                  type="button"
                  onClick={() => setLayoutFilter(ly)}
                  className={`px-3 py-1.5 rounded-full text-xs font-semibold border cursor-pointer transition-colors ${
                    layoutFilter === ly
                      ? 'bg-[#84254F] text-white border-[#84254F]'
                      : 'bg-white dark:bg-[#282A2E] text-[#444746] dark:text-[#C4C7C5] border-[#2B2B2B]/12 dark:border-white/12'
                  }`}
                >
                  {ly}
                </button>
              ))}
            </div>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <div className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#2B2B2B]/12 dark:border-white/12 bg-white dark:bg-[#282A2E] text-xs">
            <ArrowUpDown size={12.5} className="text-[#5F6368] dark:text-[#9AA0A6]" />
            <select
              id="booth-gallery-sort"
              name="boothGallerySort"
              aria-label={isId ? 'Urutkan sesi' : 'Sort sessions'}
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value as 'newest' | 'oldest')}
              className="bg-transparent font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none cursor-pointer"
            >
              <option value="newest" className="dark:bg-[#1E1F22] dark:text-[#E3E3E3]">{isId ? 'Terbaru' : 'Newest'}</option>
              <option value="oldest" className="dark:bg-[#1E1F22] dark:text-[#E3E3E3]">{isId ? 'Terlama' : 'Oldest'}</option>
            </select>
          </div>

          <Link
            href="/c"
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl border border-[#84254F]/30 dark:border-[#F48FB1]/30 bg-[#FAF7F0] dark:bg-[#282A2E] hover:bg-[#F3EDE2] dark:hover:bg-[#33363C] text-xs font-bold text-[#84254F] dark:text-[#F48FB1] transition-colors"
          >
            <QrCode size={13} />
            <span>{isId ? 'Klaim Struk QR' : 'Claim QR'}</span>
          </Link>
        </div>
      </div>

      {/* Empty State */}
      {filteredSessions.length === 0 ? (
        <div className="bg-[#FAF7F0] dark:bg-[#282A2E] rounded-3xl border border-[#2B2B2B]/10 dark:border-white/10 p-8 sm:p-12 text-center max-w-xl mx-auto space-y-4">
          <div className="w-14 h-14 rounded-2xl bg-[#84254F]/12 dark:bg-[#F48FB1]/15 text-[#84254F] dark:text-[#F48FB1] flex items-center justify-center mx-auto">
            <Camera size={26} />
          </div>
          <div className="space-y-1.5">
            <h3 className="font-display text-lg sm:text-xl font-extrabold text-[#1E2D4D] dark:text-[#E3E3E3]">
              {sessions.length === 0
                ? isId ? 'Belum Ada Photobooth yang Dipublikasikan' : 'No Public Photobooth Sessions Yet'
                : isId ? 'Tidak Ada Sesi yang Cocok' : 'No Matching Sessions'}
            </h3>
            <p className="text-xs sm:text-sm text-[#5C6573] dark:text-[#9AA0A6] leading-relaxed">
              {sessions.length === 0
                ? isId
                  ? 'Hasil photobooth bersifat privat secara default hingga penyelenggara memilih sesi yang boleh tampil di publik. Jika Anda memotret di bilik foto, buka langsung lewat kode struk QR Anda.'
                  : 'Photobooth sessions stay private until published by organizers. Use your printed QR receipt to claim your private session.'
                : isId
                ? 'Coba ubah kata kunci pencarian atau reset filter format di atas.'
                : 'Try adjusting your search query or layout filter.'}
            </p>
          </div>
          <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
            <Link
              href="/c"
              className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#84254F] hover:bg-[#6E1D41] text-white text-xs font-bold transition-colors"
            >
              <QrCode size={14} />
              <span>{isId ? 'Buka via Struk QR' : 'Open QR Claim'}</span>
            </Link>
            {(userRole === 'ADMIN' || userRole === 'ORGANIZER') && (
              <Link
                href="/portal/sessions"
                className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#2B2B2B]/15 dark:border-white/15 bg-white dark:bg-[#1E1F22] text-[#1E2D4D] dark:text-[#E3E3E3] text-xs font-bold transition-colors"
              >
                <Settings size={14} />
                <span>{isId ? 'Pilih Sesi di Portal Admin' : 'Select Sessions in Admin'}</span>
              </Link>
            )}
          </div>
        </div>
      ) : (
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4 gap-3.5 sm:gap-4">
          {filteredSessions.map((session) => {
            const dateLabel = (() => {
              try {
                return new Date(session.createdAt).toLocaleString(isId ? 'id-ID' : 'en-GB', {
                  day: 'numeric',
                  month: 'short',
                  hour: '2-digit',
                  minute: '2-digit',
                });
              } catch {
                return '';
              }
            })();

            return (
              <article
                key={session.sessionKey}
                className="group bg-[#F9F8F4] dark:bg-[#282A2E] rounded-2xl border border-[#2B2B2B]/10 dark:border-white/10 hover:border-[#84254F]/45 dark:hover:border-[#F48FB1]/45 shadow-2xs hover:shadow-md transition-all overflow-hidden flex flex-col"
              >
                <button
                  type="button"
                  onClick={() => onSelectBoothKey(session.sessionKey)}
                  className="relative aspect-[4/5] w-full bg-[#ECE8DC] dark:bg-[#18191C] overflow-hidden flex items-center justify-center p-2.5 cursor-pointer text-left"
                >
                  {session.thumbnailUrl || session.files.stripUrl ? (
                    // eslint-disable-next-line @next/next/no-img-element
                    <img
                      src={session.thumbnailUrl || session.files.stripUrl || ''}
                      alt={session.title}
                      loading="lazy"
                      className="max-w-full max-h-full object-contain rounded-lg shadow-sm group-hover:scale-[1.03] transition-transform duration-300"
                    />
                  ) : (
                    <Camera className="w-10 h-10 text-[#5C6573]/50" />
                  )}

                  <span className="absolute top-2.5 left-2.5 px-2 py-0.5 rounded-full bg-[#84254F]/90 text-white text-[10px] font-black tracking-wide uppercase backdrop-blur-xs">
                    {session.shortCode}
                  </span>

                  {(session.files.webmUrl || session.files.boomerangUrl) && (
                    <span className="absolute top-2.5 right-2.5 px-2 py-0.5 rounded-full bg-black/65 text-[#FFD100] text-[10px] font-bold inline-flex items-center gap-1 backdrop-blur-xs">
                      <Film size={10} />
                      <span>Video</span>
                    </span>
                  )}
                </button>

                <div className="p-3.5 space-y-2.5 flex-1 flex flex-col justify-between bg-white dark:bg-[#1E1F22]">
                  <div>
                    <div className="flex items-start justify-between gap-2">
                      <h3 className="text-[13.5px] font-extrabold text-[#1E2D4D] dark:text-[#E3E3E3] truncate">
                        {session.title}
                      </h3>
                      <span className="text-[10.5px] text-[#5F6368] dark:text-[#9AA0A6] whitespace-nowrap shrink-0">
                        {dateLabel}
                      </span>
                    </div>

                    <div className="mt-1.5 flex flex-wrap items-center gap-1">
                      {session.files.stripUrl && (
                        <span className="px-1.5 py-0.5 rounded bg-[#FAF7F0] dark:bg-[#282A2E] border border-[#2B2B2B]/10 dark:border-white/10 text-[10px] font-semibold text-[#1E2D4D] dark:text-[#E3E3E3]">
                          Strip
                        </span>
                      )}
                      {session.files.stripUrl && (
                        <span className="px-1.5 py-0.5 rounded bg-[#F4EEF8] dark:bg-[#5B2C6F]/30 text-[10px] font-semibold text-[#5B2C6F] dark:text-[#D7AEFB]">
                          4R & Story 9:16
                        </span>
                      )}
                      {session.files.boomerangUrl && (
                        <span className="px-1.5 py-0.5 rounded bg-rose-50 dark:bg-rose-500/15 text-[10px] font-semibold text-[#D12730] dark:text-[#F28B82]">
                          Boomerang
                        </span>
                      )}
                      {session.files.rawStills.length > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-[#E8F0FE] dark:bg-[#004A77]/60 text-[10px] font-semibold text-[#1E2D4D] dark:text-[#C2E7FF]">
                          {session.files.rawStills.length} Pose
                        </span>
                      )}
                      {session.files.rawVideos.length > 0 && (
                        <span className="px-1.5 py-0.5 rounded bg-emerald-50 dark:bg-emerald-500/15 text-[10px] font-semibold text-emerald-700 dark:text-emerald-300">
                          {session.files.rawVideos.length} Klip
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="pt-2 border-t border-[#2B2B2B]/8 dark:border-white/10 flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => onSelectBoothKey(session.sessionKey)}
                      className="flex-1 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#84254F] hover:bg-[#6E1D41] text-white text-xs font-bold transition-colors cursor-pointer"
                    >
                      <Sparkles size={13} />
                      <span>{isId ? 'Buka Studio' : 'Open Studio'}</span>
                    </button>

                    <a
                      href={session.downloadAllUrl}
                      download
                      onClick={() => {
                        recordEventMetric(event.slug, 'DOWNLOAD', accessKey);
                        trackGalleryEvent({
                          eventSlug: event.slug,
                          eventId: event.id,
                          mediaId: resolveSessionMediaId(session, 'strip'),
                          action: 'MEDIA_ZIP_DOWNLOAD',
                          metadata: {
                            channel: 'photobooth',
                            source: 'photobooth_card_zip',
                            sessionKey: session.sessionKey,
                            shortCode: session.shortCode,
                            style: session.style,
                          },
                        });
                      }}
                      title={isId ? 'Unduh Semua (ZIP)' : 'Download All (ZIP)'}
                      className="p-2 rounded-xl border border-[#2B2B2B]/12 dark:border-white/12 bg-[#FAF7F0] dark:bg-[#282A2E] hover:bg-[#EFECE4] dark:hover:bg-[#33363C] text-[#1E2D4D] dark:text-[#E3E3E3] transition-colors"
                    >
                      <ArchiveIcon />
                    </a>

                    <button
                      type="button"
                      onClick={() => void handleShareSession(session)}
                      title={isId ? 'Bagikan sesi' : 'Share session'}
                      className="p-2 rounded-xl border border-[#2B2B2B]/12 dark:border-white/12 bg-[#FAF7F0] dark:bg-[#282A2E] hover:bg-[#EFECE4] dark:hover:bg-[#33363C] text-[#425D9A] dark:text-[#8AB4F8] transition-colors cursor-pointer"
                    >
                      <Share2 size={14} />
                    </button>
                  </div>
                </div>
              </article>
            );
          })}
        </div>
      )}
    </div>
  );
}

function ArchiveIcon() {
  return <FileArchive size={14} />;
}
