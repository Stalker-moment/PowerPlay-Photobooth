'use client';
import { useLanguage } from '../../../components/LanguageProvider';

import { useEffect, useState, use, useRef, useCallback, useMemo, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Calendar,
  MapPin,
  Share2,
  Check,
  Camera,
  Sparkles,
  SlidersHorizontal,
  Download,
  Play,
  ArrowLeft,
  ArrowUp,
  ArrowUpDown,
  UploadCloud,
  ChevronRight,
  ChevronLeft,
  UserCheck,
  Lock,
  Layers,
  Key,
  Mail,
  UserPlus,
  Heart,
  CheckSquare,
  Square,
  Archive,
  Loader2,
  ShieldCheck,
  X,
  ExternalLink,
  HardDrive,
  Folder,
  FolderOpen,
  LayoutGrid,
  List,
  Search,
  Image as ImageIcon,
  Film,
  Link2,
  Info,
  ZoomIn,
  ZoomOut,
  MoreVertical,
  Eye,
  CheckCheck,
  ArrowUpRight,
} from 'lucide-react';
import Navbar from '../../../components/Navbar';
import StudioLoader from '../../../components/StudioLoader';
import UserAuthModal from '../../../components/UserAuthModal';
import SelfieModal from '../../../components/SelfieModal';
import PublicPhotoboothGallery from '../../../components/booth/PublicPhotoboothGallery';
import {
  trackGalleryEvent,
  flushPendingGalleryAnalytics,
  getPendingGalleryAnalyticsCount,
} from '../../../lib/galleryAnalytics';
import {
  API_BASE,
  getMediaOriginalDownloadUrl,
  getMediaVideoStreamUrl,
  getEvent,
  getEventMedia,
  getEventMediaItem,
  getEventPersonalMedia,
  acceptEventInvitation,
  toggleMediaFavorite,
  createExportJob,
  getExportJob,
  cancelExportJob,
  getDirectExportStreamUrl,
  submitMatchFeedback,
  deleteMatchFeedback,
  getEventBoothTemplate,
  resolveClaimToken,
  claimSession,
  recordEventMetric,
  SessionClaimItem,
  getAuthToken,
  getAuthUser,
  EventItem,
  EventFolderItem,
  MediaItem,
  User,
  ExportJobItem,
  formatTimestamp,
} from '../../../lib/api';

function formatFileSize(bytes?: number | null): string {
  if (!bytes || bytes <= 0) return '';
  if (bytes >= 1024 * 1024 * 1024) return `${(bytes / 1024 ** 3).toFixed(2)} GB`;
  if (bytes >= 1024 * 1024) return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
  if (bytes >= 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${bytes} B`;
}

function parseMediaDisplay(m: MediaItem): { fileName: string; folderPath: string; sizeLabel: string } {
  const raw = (m.originalName || '').replace(/^\/+|\/+$/g, '');
  if (!raw) {
    return {
      fileName: m.type === 'VIDEO' ? `Video_${m.id}.mp4` : `Foto_${m.id}.jpg`,
      folderPath: '',
      sizeLabel: formatFileSize(m.originalSize),
    };
  }
  const parts = raw.split('/').filter(Boolean);
  const fileName = parts[parts.length - 1] || raw;
  const folderPath = parts.length > 1 ? parts.slice(0, -1).join(' / ') : '';
  return {
    fileName,
    folderPath,
    sizeLabel: formatFileSize(m.originalSize),
  };
}

interface PageProps {
  params: Promise<{ slug: string }>;
}

function EventDetailContent({ slug }: { slug: string }) {
  const {t,language} = useLanguage();
  const searchParams = useSearchParams();
  const accessKey = searchParams.get('accessKey') || undefined;
  const inviteToken = searchParams.get('invite') || undefined;
  const claimToken = searchParams.get('claim') || undefined;
  const urlFolderParam = (searchParams.get('folder') || '').trim().replace(/^\/+|\/+$/g, '');
  const urlFileParamRaw = searchParams.get('file');
  const urlFileId =
    urlFileParamRaw && /^\d+$/.test(urlFileParamRaw.trim()) ? parseInt(urlFileParamRaw.trim(), 10) : null;
  const urlBoothParam = (searchParams.get('booth') || '').trim() || null;

  const [event, setEvent] = useState<EventItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Invitation state
  const [acceptingInvite, setAcceptingInvite] = useState(false);
  const [inviteFeedback, setInviteFeedback] = useState<{ message: string; error?: boolean } | null>(null);

  // QR Session Claim state
  const [claimResolved, setClaimResolved] = useState<any | null>(null);
  const [claimLoading, setClaimLoading] = useState(false);
  const [claiming, setClaiming] = useState(false);
  const [claimFeedback, setClaimFeedback] = useState<{ message: string; error?: boolean } | null>(null);

  // User state
  const [user, setUser] = useState<User | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showSelfieModal, setShowSelfieModal] = useState(false);

  // Active tab: 'all' (Drive Acara), 'photobooth' (dedicated QR-Claim studio gallery), or 'personal' (My Face)
  const initialTabParam = searchParams.get('tab');
  const [activeTab, setActiveTab] = useState<'personal' | 'all' | 'photobooth'>(
    initialTabParam === 'personal'
      ? 'personal'
      : initialTabParam === 'photobooth' || urlBoothParam
      ? 'photobooth'
      : 'all'
  );
  const [selectedBoothKey, setSelectedBoothKey] = useState<string | null>(urlBoothParam);
  const [photoboothCount, setPhotoboothCount] = useState<number | null>(null);

  // Personal media state
  const [personalMedia, setPersonalMedia] = useState<MediaItem[]>([]);
  const [personalLoading, setPersonalLoading] = useState(false);
  const [personalStatus, setPersonalStatus] = useState<{ locked?: boolean; consentRevoked?: boolean; needsFaceScan?: boolean; code?: string; error?: string } | null>(null);
  const [sensitivity, setSensitivity] = useState(0.5);

  // Google Drive-style Explorer & Progressive Infinite Scroll state
  const [allMedia, setAllMedia] = useState<MediaItem[]>([]);
  const [allMediaLoading, setAllMediaLoading] = useState(false);
  const [allMediaLoadingMore, setAllMediaLoadingMore] = useState(false);
  const [allMediaHasMore, setAllMediaHasMore] = useState(false);
  const [allMediaTotal, setAllMediaTotal] = useState(0);
  const [mediaTypeFilter, setMediaTypeFilter] = useState<'ALL' | 'PHOTO' | 'VIDEO'>('ALL');
  const [favoritesOnly, setFavoritesOnly] = useState<boolean>(false);
  const [currentFolder, setCurrentFolder] = useState<string>(urlFolderParam);
  const [folders, setFolders] = useState<EventFolderItem[]>([]);
  const [rootFolders, setRootFolders] = useState<EventFolderItem[]>([]);
  const [searchInput, setSearchInput] = useState<string>('');
  const [searchQuery, setSearchQuery] = useState<string>('');
  const [sortBy, setSortBy] = useState<'newest' | 'oldest' | 'name_asc' | 'name_desc' | 'size_desc'>('newest');
  const [viewMode, setViewMode] = useState<'grid' | 'list'>('grid');

  const nextPageRef = useRef<number>(1);
  const loadingMoreRef = useRef<boolean>(false);
  const hasMoreRef = useRef<boolean>(false);
  const fetchEpochRef = useRef<number>(0);
  const abortControllerRef = useRef<AbortController | null>(null);
  const loadMoreSentinelRef = useRef<HTMLDivElement | null>(null);

  // Hydrate saved Grid/List view mode
  useEffect(() => {
    try {
      const saved = window.localStorage.getItem('pp_event_view_mode');
      if (saved === 'grid' || saved === 'list') setViewMode(saved);
    } catch {}
  }, []);

  const handleSetViewMode = (mode: 'grid' | 'list') => {
    setViewMode(mode);
    try { window.localStorage.setItem('pp_event_view_mode', mode); } catch {}
  };

  // Debounce Drive-style search input (250ms)
  useEffect(() => {
    const tmr = window.setTimeout(() => {
      setSearchQuery(searchInput.trim());
    }, 250);
    return () => window.clearTimeout(tmr);
  }, [searchInput]);

  // Google Drive-style Full-Screen Preview Viewer & Per-File URL state
  const [selectedMedia, setSelectedMedia] = useState<MediaItem | null>(null);
  const [deepLinkLoading, setDeepLinkLoading] = useState(false);
  const [deepLinkError, setDeepLinkError] = useState<string | null>(null);
  const [deepLinkNeighbors, setDeepLinkNeighbors] = useState<{ prevId: number | null; nextId: number | null }>({
    prevId: null,
    nextId: null,
  });
  const [zoomLevel, setZoomLevel] = useState<number>(1);
  const [showViewerInfo, setShowViewerInfo] = useState<boolean>(false);
  const [videoLoadError, setVideoLoadError] = useState<string | null>(null);
  const [copiedFileId, setCopiedFileId] = useState<number | null>(null);
  const touchStartRef = useRef<{ x: number; y: number } | null>(null);
  const lastTrackedMediaViewRef = useRef<string | null>(null);
  const closingFileIdRef = useRef<number | null>(null);
  const lastPlayedVideoIdRef = useRef<number | null>(null);
  const lastTrackedSearchRef = useRef<string>('');

  // Share link feedback
  const [copied, setCopied] = useState(false);

  // Selection across pagination + Google Drive interactive state (Shift/Ctrl, Hold Menu, Marquee, Shortcuts)
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  const [selectionAnchorId, setSelectionAnchorId] = useState<number | null>(null);
  const [focusedMediaId, setFocusedMediaId] = useState<number | null>(null);
  const [contextMenu, setContextMenu] = useState<{
    media: MediaItem;
    x: number;
    y: number;
    mode: 'popover' | 'sheet';
  } | null>(null);
  const [sheetDragY, setSheetDragY] = useState<number>(0);
  const [sheetDragging, setSheetDragging] = useState<boolean>(false);
  const sheetDragRef = useRef<{ startY: number; startTime: number; active: boolean } | null>(null);
  const sheetScrollRef = useRef<HTMLDivElement | null>(null);
  const [driveToast, setDriveToast] = useState<string | null>(null);
  const driveToastTimerRef = useRef<number | null>(null);
  const searchInputRef = useRef<HTMLInputElement | null>(null);
  const filesGridRef = useRef<HTMLDivElement | null>(null);
  const longPressTimerRef = useRef<number | null>(null);
  const longPressOriginRef = useRef<{ x: number; y: number } | null>(null);
  const longPressTriggeredRef = useRef<boolean>(false);
  const [marqueeRect, setMarqueeRect] = useState<{ left: number; top: number; width: number; height: number } | null>(
    null
  );
  const marqueeRef = useRef<{
    startX: number;
    startY: number;
    additive: boolean;
    initialIds: number[];
    active: boolean;
  } | null>(null);
  const marqueeJustFinishedRef = useRef<boolean>(false);
  // Match feedback filter: 'all' | 'confirmed' | 'hide_rejected'
  const [feedbackFilter, setFeedbackFilter] = useState<'all' | 'confirmed' | 'hide_rejected'>('all');
  // Export job state
  const [exportJob, setExportJob] = useState<ExportJobItem | null>(null);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [boothTemplate, setBoothTemplate] = useState<any | null>(null);

  const handleFeedback = async (mediaId: number, feedback: 'CONFIRMED' | 'REJECTED') => {
    if (!user) {
      showDriveToast(
        language === 'id'
          ? 'Masuk dulu untuk menandai kehadiran Anda di file ini.'
          : 'Please sign in first to tag yourself in this file.'
      );
      setShowAuthModal(true);
      return;
    }

    const sourceItem =
      (selectedMedia?.id === mediaId ? selectedMedia : null) ||
      allMedia.find((m) => m.id === mediaId) ||
      personalMedia.find((m) => m.id === mediaId) ||
      null;

    const prevAll = allMedia;
    const prevPersonal = personalMedia;
    const prevSelected = selectedMedia;

    // Optimistic UI update across ALL tabs + open viewer
    setAllMedia((prev) =>
      prev.map((item) => (item.id === mediaId ? { ...item, userFeedback: feedback } : item))
    );
    setPersonalMedia((prev) => {
      const exists = prev.some((item) => item.id === mediaId);
      if (exists) {
        return prev.map((item) => (item.id === mediaId ? { ...item, userFeedback: feedback } : item));
      }
      if (feedback === 'CONFIRMED' && sourceItem) {
        return [
          {
            ...sourceItem,
            userFeedback: 'CONFIRMED',
            matchSource: 'USER_CONFIRMED',
            similarityScore: sourceItem.similarityScore ?? 100,
            confidenceScore: sourceItem.confidenceScore ?? 100,
          },
          ...prev,
        ];
      }
      return prev;
    });
    if (selectedMedia?.id === mediaId) {
      setSelectedMedia((prev) => (prev ? { ...prev, userFeedback: feedback } : null));
    }

    try {
      await submitMatchFeedback(mediaId, feedback);
      if (feedback === 'CONFIRMED') {
        showDriveToast(
          language === 'id'
            ? sourceItem?.type === 'VIDEO'
              ? 'Tersimpan! Video ini masuk ke Foto Wajah Saya.'
              : 'Tersimpan! Foto ini masuk ke Foto Wajah Saya.'
            : 'Saved! Added to My Face Photos.'
        );
      } else {
        showDriveToast(
          language === 'id' ? 'Ditandai bukan Anda di file ini.' : 'Marked as not you.'
        );
      }
    } catch (err: any) {
      console.error('Failed to submit match feedback:', err);
      setAllMedia(prevAll);
      setPersonalMedia(prevPersonal);
      setSelectedMedia(prevSelected);
      showDriveToast(
        err?.message || (language === 'id' ? 'Gagal menyimpan penandaan.' : 'Failed to save feedback.')
      );
    }
  };

  const handleClearFeedback = async (mediaId: number) => {
    if (!user) {
      setShowAuthModal(true);
      return;
    }

    const prevAll = allMedia;
    const prevPersonal = personalMedia;
    const prevSelected = selectedMedia;

    // Optimistic UI update across ALL tabs + viewer
    setAllMedia((prev) =>
      prev.map((item) => (item.id === mediaId ? { ...item, userFeedback: null } : item))
    );
    setPersonalMedia((prev) =>
      prev
        .filter((item) => !(item.id === mediaId && item.matchSource === 'USER_CONFIRMED'))
        .map((item) => (item.id === mediaId ? { ...item, userFeedback: null } : item))
    );
    if (selectedMedia?.id === mediaId) {
      setSelectedMedia((prev) => (prev ? { ...prev, userFeedback: null } : null));
    }

    try {
      await deleteMatchFeedback(mediaId);
      showDriveToast(language === 'id' ? 'Penandaan dibatalkan.' : 'Tag removed.');
    } catch (err: any) {
      console.error('Failed to clear match feedback:', err);
      setAllMedia(prevAll);
      setPersonalMedia(prevPersonal);
      setSelectedMedia(prevSelected);
      showDriveToast(
        err?.message || (language === 'id' ? 'Gagal membatalkan penandaan.' : 'Failed to remove feedback.')
      );
    }
  };

  const showDriveToast = useCallback((message: string) => {
    setDriveToast(message);
    if (driveToastTimerRef.current) {
      window.clearTimeout(driveToastTimerRef.current);
    }
    driveToastTimerRef.current = window.setTimeout(() => {
      setDriveToast(null);
      driveToastTimerRef.current = null;
    }, 2400);
  }, []);

  const toggleSelectMedia = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
    setSelectionAnchorId(id);
    setFocusedMediaId(id);
  };

  const selectAllVisible = () => {
    const visibleList = activeTab === 'personal' ? personalMedia : activeTab === 'all' ? displayedAllMedia : [];
    const visibleIds = visibleList.map((m) => m.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every((id) => selectedIds.includes(id));
    if (allSelected) {
      setSelectedIds((prev) => prev.filter((id) => !visibleIds.includes(id)));
    } else {
      setSelectedIds((prev) => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  const handleToggleFavorite = async (m: MediaItem) => {
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    const nextStatus = !m.isFavorited;
    setPersonalMedia((prev) =>
      prev.map((item) => (item.id === m.id ? { ...item, isFavorited: nextStatus } : item))
    );
    setAllMedia((prev) =>
      prev.map((item) => (item.id === m.id ? { ...item, isFavorited: nextStatus } : item))
    );
    if (selectedMedia && selectedMedia.id === m.id) {
      setSelectedMedia({ ...selectedMedia, isFavorited: nextStatus });
    }
    try {
      await toggleMediaFavorite(m.id);
      trackGalleryEvent({
        eventSlug: slug,
        eventId: event?.id,
        mediaId: m.id,
        action: 'MEDIA_FAVORITE',
        metadata: { favorited: nextStatus, fileName: parseMediaDisplay(m).fileName },
      });
    } catch {
      setPersonalMedia((prev) =>
        prev.map((item) => (item.id === m.id ? { ...item, isFavorited: !nextStatus } : item))
      );
      setAllMedia((prev) =>
        prev.map((item) => (item.id === m.id ? { ...item, isFavorited: !nextStatus } : item))
      );
      if (selectedMedia && selectedMedia.id === m.id) {
        setSelectedMedia({ ...selectedMedia, isFavorited: !nextStatus });
      }
    }
  };

  const handleFavoriteAllSelected = async () => {
    if (selectedIds.length === 0) return;
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    setPersonalMedia((prev) =>
      prev.map((item) => (selectedIds.includes(item.id) ? { ...item, isFavorited: true } : item))
    );
    setAllMedia((prev) =>
      prev.map((item) => (selectedIds.includes(item.id) ? { ...item, isFavorited: true } : item))
    );
    for (const id of selectedIds) {
      try {
        await toggleMediaFavorite(id);
      } catch {}
    }
  };

  const pollExportJob = (jobId: string) => {
    const interval = setInterval(async () => {
      try {
        const res = await getExportJob(jobId);
        setExportJob(res.job);
        if (res.job.status === 'READY') {
          clearInterval(interval);
          if (res.job.downloadUrl) {
            const token = getAuthToken();
            const link = document.createElement('a');
            link.href = `${API_BASE}${res.job.downloadUrl}${token ? `?token=${encodeURIComponent(token)}` : ''}`;
            link.download = `cam-export-${jobId.substring(0, 8)}.zip`;
            document.body.appendChild(link);
            link.click();
            document.body.removeChild(link);
          }
        } else if (res.job.status === 'FAILED' || res.job.status === 'CANCELLED' || res.job.status === 'EXPIRED') {
          clearInterval(interval);
        }
      } catch (err: any) {
        clearInterval(interval);
        setExportError(err.message || 'Error tracking export progress');
      }
    }, 1200);
  };

  const handleDownloadZip = async () => {
    if (selectedIds.length === 0) return;
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    recordEventMetric(slug, 'DOWNLOAD', accessKey);
    trackGalleryEvent({
      eventSlug: slug,
      eventId: event?.id,
      action: 'MEDIA_ZIP_DOWNLOAD',
      metadata: { count: selectedIds.length, mediaIds: selectedIds.slice(0, 20) },
    });

    if (selectedIds.length <= 25) {
      const streamUrl = getDirectExportStreamUrl(selectedIds);
      const link = document.createElement('a');
      link.href = streamUrl;
      link.download = `cam-selection-${Date.now()}.zip`;
      document.body.appendChild(link);
      link.click();
      document.body.removeChild(link);
      return;
    }

    setExportModalOpen(true);
    setExportError(null);
    try {
      const res = await createExportJob(selectedIds, `${event?.title || 'CAM.'} Selection`);
      setExportJob(res.job);
      pollExportJob(res.job.id);
    } catch (err: any) {
      setExportError(err.message || 'Failed to start export job');
    }
  };

  const handleCancelExport = async () => {
    if (!exportJob) return;
    try {
      await cancelExportJob(exportJob.id);
      setExportJob((prev) => (prev ? { ...prev, status: 'CANCELLED' } : null));
    } catch {}
  };

  useEffect(() => {
    const u = getAuthUser();
    setUser(u);
    if (u && getPendingGalleryAnalyticsCount() > 0) {
      void flushPendingGalleryAnalytics();
    }
    const onAuthChange = (e: any) => {
      setUser(e.detail);
      if (e.detail && getPendingGalleryAnalyticsCount() > 0) {
        void flushPendingGalleryAnalytics();
      }
    };
    window.addEventListener('auth-changed', onAuthChange);
    return () => window.removeEventListener('auth-changed', onAuthChange);
  }, []);

  // Fetch Event Details
  const fetchEventData = () => {
    if (!slug) return;
    setLoading(true);
    getEvent(slug, accessKey)
      .then((data) => {
        setEvent(data);
        setError(null);
        recordEventMetric(slug, 'VISIT', accessKey);
        trackGalleryEvent({
          eventSlug: slug,
          eventId: data.id,
          action: 'GALLERY_VIEW',
          metadata: {
            folder: urlFolderParam || undefined,
            hasDeepLinkFile: Boolean(urlFileId),
          },
          dedupeWindowMs: 5000,
        });
      })
      .catch((err) => {
        console.error(err);
        setError(err.message || t("This event link is unavailable."));
      })
      .finally(() => setLoading(false));

    getEventBoothTemplate(slug, accessKey)
      .then((res) => {
        if (res && res.template) setBoothTemplate(res.template);
      })
      .catch(() => {});
  };

  useEffect(() => {
    fetchEventData();
  }, [slug, accessKey]);

  // Handle Accept Invitation
  const handleAcceptInvite = async () => {
    if (!inviteToken) return;
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    setAcceptingInvite(true);
    setInviteFeedback(null);
    try {
      const res = await acceptEventInvitation(slug, inviteToken);
      setInviteFeedback({
        message: res.message || (language === 'id' ? 'Undangan berhasil diterima! Anda sekarang adalah anggota acara ini.' : 'Invitation accepted! You are now a member of this event.'),
      });
      fetchEventData();
    } catch (err: any) {
      setInviteFeedback({
        message: err.message || (language === 'id' ? 'Gagal menerima undangan. Pastikan Anda masuk dengan email yang tepat.' : 'Failed to accept invitation. Make sure you are signed in with the invited email.'),
        error: true,
      });
    } finally {
      setAcceptingInvite(false);
    }
  };

  // Resolve QR Claim Token if present in URL
  useEffect(() => {
    if (!claimToken) {
      setClaimResolved(null);
      return;
    }
    setClaimLoading(true);
    setClaimFeedback(null);
    resolveClaimToken(claimToken)
      .then((data) => {
        setClaimResolved(data);
      })
      .catch((err) => {
        setClaimFeedback({
          message: err.message || (language === 'id' ? 'Tautan klaim tidak valid atau telah kedaluwarsa.' : 'Claim token is invalid or expired.'),
          error: true,
        });
      })
      .finally(() => setClaimLoading(false));
  }, [claimToken, language]);

  // Handle claiming photo session to user profile
  const handleClaimSession = async () => {
    if (!claimToken) return;
    if (!user) {
      setShowAuthModal(true);
      return;
    }
    setClaiming(true);
    setClaimFeedback(null);
    try {
      const res = await claimSession(claimToken, slug);
      setClaimFeedback({
        message: res.message || (language === 'id' ? 'Sesi foto berhasil diklaim ke akun Anda!' : 'Photo session claimed to your profile!'),
      });
      // Re-resolve claim token
      const refreshed = await resolveClaimToken(claimToken);
      setClaimResolved(refreshed);
    } catch (err: any) {
      setClaimFeedback({
        message: err.message || (language === 'id' ? 'Gagal mengklaim sesi foto.' : 'Failed to claim photo session.'),
        error: true,
      });
    } finally {
      setClaiming(false);
    }
  };

  // Fetch Personal Media (includes AI face matches, Vision/Admin manual index, & user self-confirmed tags)
  useEffect(() => {
    if (!event || !user) {
      setPersonalMedia([]);
      setPersonalStatus(null);
      return;
    }
    setPersonalLoading(true);
    setPersonalStatus(null);
    if (user.hasScannedFace) {
      recordEventMetric(event.slug, 'SEARCH_ATTEMPT', accessKey);
      trackGalleryEvent({
        eventSlug: event.slug,
        eventId: event.id,
        action: 'FACE_SEARCH',
        metadata: { sensitivity },
        dedupeWindowMs: 3000,
      });
    }
    getEventPersonalMedia(event.slug, user.id, sensitivity, accessKey)
      .then((res) => {
        if (res.locked || res.code || res.consentRevoked) {
          setPersonalStatus({
            locked: res.locked,
            consentRevoked: res.consentRevoked,
            code: res.code,
            error: res.error || res.message,
          });
          setPersonalMedia([]);
          return;
        }
        const items = res.items || [];
        setPersonalStatus({ needsFaceScan: res.needsFaceScan });
        setPersonalMedia(items);
        if (items.length > 0 && user.hasScannedFace) {
          recordEventMetric(event.slug, 'SEARCH_MATCH', accessKey);
        }
      })
      .catch((err) => {
        console.error('Failed to load event personal media:', err);
        setPersonalStatus({ error: err.message || 'Gagal memuat galeri pribadi' });
      })
      .finally(() => setPersonalLoading(false));
  }, [event, user, sensitivity, accessKey]);

  // Progressive Infinite Scroll loader (Google Drive-style — zero pagination!)
  const BATCH_SIZE = 30;

  const fetchMediaBatch = useCallback(
    async (pageNum: number, append: boolean) => {
      if (!event) return;
      if (append && (loadingMoreRef.current || !hasMoreRef.current)) return;

      if (!append) {
        abortControllerRef.current?.abort();
        const ctrl = new AbortController();
        abortControllerRef.current = ctrl;
        const epoch = ++fetchEpochRef.current;
        setAllMediaLoading(true);
        loadingMoreRef.current = true;
        try {
          const filter = mediaTypeFilter === 'ALL' ? undefined : mediaTypeFilter;
          const res = await getEventMedia(event.slug, 1, BATCH_SIZE, filter, accessKey, {
            folder: currentFolder || undefined,
            q: searchQuery || undefined,
            sort: sortBy,
            signal: ctrl.signal,
          });
          if (epoch !== fetchEpochRef.current) return;
          const incoming = res.items || [];
          setAllMedia(incoming);
          const incomingFolders = res.folders || [];
          setFolders(incomingFolders);
          if (!currentFolder && !searchQuery && mediaTypeFilter === 'ALL') {
            setRootFolders(incomingFolders);
          }
          setAllMediaTotal(res.total ?? incoming.length);
          const more = Boolean(res.hasMore);
          setAllMediaHasMore(more);
          hasMoreRef.current = more;
          nextPageRef.current = 2;
        } catch (err: any) {
          if (err?.name !== 'AbortError') console.error(err);
        } finally {
          if (epoch === fetchEpochRef.current) {
            setAllMediaLoading(false);
            loadingMoreRef.current = false;
          }
        }
        return;
      }

      // Append next batch progressively
      const epoch = fetchEpochRef.current;
      loadingMoreRef.current = true;
      setAllMediaLoadingMore(true);
      try {
        const filter = mediaTypeFilter === 'ALL' ? undefined : mediaTypeFilter;
        const res = await getEventMedia(event.slug, pageNum, BATCH_SIZE, filter, accessKey, {
          folder: currentFolder || undefined,
          q: searchQuery || undefined,
          sort: sortBy,
          signal: abortControllerRef.current?.signal,
        });
        if (epoch !== fetchEpochRef.current) return;
        const incoming = res.items || [];
        setAllMedia((prev) => {
          const seen = new Set(prev.map((p) => p.id));
          const uniqueNew = incoming.filter((item) => !seen.has(item.id));
          return uniqueNew.length > 0 ? [...prev, ...uniqueNew] : prev;
        });
        setAllMediaTotal(res.total ?? 0);
        const more = Boolean(res.hasMore) && incoming.length > 0;
        setAllMediaHasMore(more);
        hasMoreRef.current = more;
        nextPageRef.current = pageNum + 1;
      } catch (err: any) {
        if (err?.name !== 'AbortError') console.error(err);
      } finally {
        if (epoch === fetchEpochRef.current) {
          setAllMediaLoadingMore(false);
          loadingMoreRef.current = false;
        }
      }
    },
    [event, mediaTypeFilter, currentFolder, searchQuery, sortBy, accessKey]
  );

  // Reset & load batch 1 whenever folder, search, sort, type filter, or event changes
  useEffect(() => {
    if (!event || activeTab !== 'all') return;
    void fetchMediaBatch(1, false);
    return () => {
      abortControllerRef.current?.abort();
    };
  }, [event, activeTab, fetchMediaBatch]);

  // Progressive Scroll Observer (preloads 450px before bottom — silky smooth like Google Drive)
  useEffect(() => {
    if (activeTab !== 'all' || !allMediaHasMore || allMediaLoading) return;
    const node = loadMoreSentinelRef.current;
    if (!node || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries[0]?.isIntersecting && hasMoreRef.current && !loadingMoreRef.current) {
          void fetchMediaBatch(nextPageRef.current, true);
        }
      },
      { rootMargin: '450px 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, [activeTab, allMediaHasMore, allMediaLoading, allMedia.length, fetchMediaBatch]);

  // Filtered personal list + active Lightbox list for Google Drive-style Left/Right navigation
  const visiblePersonalMedia = useMemo(
    () =>
      personalMedia.filter((m) => {
        if (feedbackFilter === 'confirmed') return m.userFeedback === 'CONFIRMED';
        if (feedbackFilter === 'hide_rejected') return m.userFeedback !== 'REJECTED';
        return true;
      }),
    [personalMedia, feedbackFilter]
  );

  const displayedAllMedia = useMemo(
    () => (favoritesOnly ? allMedia.filter((item) => item.isFavorited) : allMedia),
    [allMedia, favoritesOnly]
  );

  const activeLightboxList =
    activeTab === 'personal' ? visiblePersonalMedia : activeTab === 'all' ? displayedAllMedia : [];
  const selectedMediaIndex = selectedMedia
    ? activeLightboxList.findIndex((item) => item.id === selectedMedia.id)
    : -1;

  // Build Google Drive-style shareable per-folder, per-file, and per-tab URLs
  const buildEventUrl = useCallback(
    (opts: { folder?: string | null; file?: number | null; tab?: 'personal' | 'all' | 'photobooth'; booth?: string | null }) => {
      const params = new URLSearchParams();
      if (accessKey) params.set('accessKey', accessKey);
      const targetTab = opts.tab !== undefined ? opts.tab : activeTab;
      if (targetTab === 'personal') params.set('tab', 'personal');
      if (targetTab === 'photobooth') {
        params.set('tab', 'photobooth');
        const targetBooth = opts.booth !== undefined ? opts.booth : selectedBoothKey;
        if (targetBooth) params.set('booth', targetBooth);
      }
      const targetFolder = opts.folder !== undefined ? opts.folder : currentFolder;
      if (targetFolder && targetTab === 'all') params.set('folder', targetFolder);
      if (opts.file) params.set('file', String(opts.file));
      const qs = params.toString();
      return `/events/${encodeURIComponent(slug)}${qs ? `?${qs}` : ''}`;
    },
    [slug, accessKey, activeTab, currentFolder, selectedBoothKey]
  );

  // Sync folder & booth tab state with URL params on Back/Forward navigation
  useEffect(() => {
    setCurrentFolder(urlFolderParam);
  }, [urlFolderParam]);

  useEffect(() => {
    if (initialTabParam === 'photobooth' || urlBoothParam) {
      setActiveTab('photobooth');
    } else if (initialTabParam === 'personal') {
      setActiveTab('personal');
    } else if (urlFolderParam) {
      setActiveTab('all');
    }
    setSelectedBoothKey(urlBoothParam);
  }, [initialTabParam, urlBoothParam, urlFolderParam]);

  const switchMainTab = useCallback(
    (nextTab: 'personal' | 'all' | 'photobooth', opts?: { folder?: string | null; booth?: string | null }) => {
      setSelectedIds([]);
      setFocusedMediaId(null);
      setActiveTab(nextTab);
      if (nextTab === 'photobooth') {
        const nextBooth = opts?.booth !== undefined ? opts.booth : null;
        setSelectedBoothKey(nextBooth);
        if (typeof window !== 'undefined') {
          window.history.pushState(null, '', buildEventUrl({ tab: 'photobooth', booth: nextBooth, folder: null, file: null }));
        }
        return;
      }
      setSelectedBoothKey(null);
      if (opts?.folder !== undefined) {
        setCurrentFolder(opts.folder || '');
      }
      if (typeof window !== 'undefined') {
        window.history.pushState(
          null,
          '',
          buildEventUrl({ tab: nextTab, folder: opts?.folder !== undefined ? opts.folder : null, booth: null, file: null })
        );
      }
    },
    [buildEventUrl]
  );

  const handleSelectBoothSession = useCallback(
    (sessionKey: string | null) => {
      setSelectedBoothKey(sessionKey);
      if (typeof window !== 'undefined') {
        window.history.pushState(null, '', buildEventUrl({ tab: 'photobooth', booth: sessionKey, folder: null, file: null }));
      }
    },
    [buildEventUrl]
  );

  const navigateToFolder = useCallback(
    (nextFolder: string) => {
      const normalized = nextFolder.trim().replace(/^\/+|\/+$/g, '');
      setCurrentFolder(normalized);
      if (normalized) {
        trackGalleryEvent({
          eventSlug: slug,
          eventId: event?.id,
          action: 'FOLDER_OPEN',
          metadata: { folderPath: normalized },
        });
      }
      if (typeof window !== 'undefined') {
        const nextUrl = buildEventUrl({ folder: normalized || null, file: null, tab: 'all' });
        window.history.pushState(null, '', nextUrl);
      }
    },
    [buildEventUrl, slug, event?.id]
  );

  const openMediaViewer = useCallback(
    (media: MediaItem, mode: 'push' | 'replace' = 'push') => {
      closingFileIdRef.current = null;
      setSelectedMedia(media);
      setDeepLinkError(null);
      setDeepLinkLoading(false);
      setZoomLevel(1);
      setShowViewerInfo(false);
      setVideoLoadError(null);
      setDeepLinkNeighbors({ prevId: null, nextId: null });
      if (typeof window !== 'undefined') {
        const nextUrl = buildEventUrl({ file: media.id });
        if (mode === 'push') {
          window.history.pushState({ ppFileViewer: true, fileId: media.id }, '', nextUrl);
        } else {
          const keepPushedFlag = Boolean((window.history.state as any)?.ppFileViewer);
          window.history.replaceState({ ppFileViewer: keepPushedFlag, fileId: media.id }, '', nextUrl);
        }
      }
    },
    [buildEventUrl]
  );

  const closeMediaViewer = useCallback(() => {
    closingFileIdRef.current = selectedMedia?.id ?? urlFileId ?? null;
    setSelectedMedia(null);
    setDeepLinkLoading(false);
    setDeepLinkError(null);
    setZoomLevel(1);
    setShowViewerInfo(false);
    setDeepLinkNeighbors({ prevId: null, nextId: null });
    if (typeof window !== 'undefined') {
      if ((window.history.state as any)?.ppFileViewer) {
        window.history.back();
      } else {
        const cleanUrl = buildEventUrl({ file: null });
        window.history.replaceState(null, '', cleanUrl);
      }
    }
  }, [buildEventUrl, selectedMedia?.id, urlFileId]);

  const handleCopyFileLink = useCallback(
    async (media: MediaItem) => {
      if (typeof window === 'undefined') return;
      const relUrl = buildEventUrl({ file: media.id });
      const fullUrl = `${window.location.origin}${relUrl}`;
      try {
        await navigator.clipboard.writeText(fullUrl);
        setCopiedFileId(media.id);
        trackGalleryEvent({
          eventSlug: slug,
          eventId: event?.id,
          mediaId: media.id,
          action: 'MEDIA_COPY_LINK',
          metadata: { fileName: parseMediaDisplay(media).fileName },
        });
        window.setTimeout(() => {
          setCopiedFileId((curr) => (curr === media.id ? null : curr));
        }, 2200);
      } catch {
        setCopiedFileId(null);
      }
    },
    [buildEventUrl, slug, event?.id]
  );

  // Track every individual media open (viewer click, prev/next arrow, deep-link ?file=<id>)
  useEffect(() => {
    if (!selectedMedia) {
      lastTrackedMediaViewRef.current = null;
      lastPlayedVideoIdRef.current = null;
      return;
    }
    const key = `${slug}:${selectedMedia.id}`;
    if (lastTrackedMediaViewRef.current === key) return;
    lastTrackedMediaViewRef.current = key;
    lastPlayedVideoIdRef.current = null;
    const { fileName, folderPath } = parseMediaDisplay(selectedMedia);
    trackGalleryEvent({
      eventSlug: slug,
      eventId: event?.id,
      mediaId: selectedMedia.id,
      action: 'MEDIA_VIEW',
      metadata: {
        fileName,
        type: selectedMedia.type,
        folderPath: folderPath || undefined,
      },
      dedupeWindowMs: 1200,
    });
  }, [selectedMedia?.id, slug, event?.id]);

  // Track debounced Drive search queries
  useEffect(() => {
    const q = searchQuery.trim();
    if (!q || q.length < 2 || q === lastTrackedSearchRef.current) return;
    lastTrackedSearchRef.current = q;
    trackGalleryEvent({
      eventSlug: slug,
      eventId: event?.id,
      action: 'SEARCH_QUERY',
      metadata: { query: q, folder: currentFolder || undefined },
      dedupeWindowMs: 1500,
    });
  }, [searchQuery, slug, event?.id, currentFolder]);

  const applyViewerZoom = useCallback(
    (nextZoom: number, trigger: 'button' | 'double-click' | 'keyboard') => {
      const clamped = Math.max(1, Math.min(3, Number(nextZoom.toFixed(2))));
      setZoomLevel(clamped);
      if (clamped > 1 && selectedMedia) {
        trackGalleryEvent({
          eventSlug: slug,
          eventId: event?.id,
          mediaId: selectedMedia.id,
          action: 'MEDIA_ZOOM',
          metadata: {
            zoomPercent: Math.round(clamped * 100),
            trigger,
            fileName: parseMediaDisplay(selectedMedia).fileName,
          },
          dedupeWindowMs: 400,
        });
      }
    },
    [selectedMedia, slug, event?.id]
  );

  const trackSingleMediaDownload = useCallback(
    (media: MediaItem, source: string) => {
      recordEventMetric(slug, 'DOWNLOAD', accessKey);
      trackGalleryEvent({
        eventSlug: slug,
        eventId: event?.id,
        mediaId: media.id,
        action: 'MEDIA_DOWNLOAD',
        metadata: { fileName: parseMediaDisplay(media).fileName, type: media.type, source },
      });
    },
    [slug, accessKey, event?.id]
  );

  const trackOpenInDrive = useCallback(
    (media: MediaItem, source: string) => {
      recordEventMetric(slug, 'DOWNLOAD', accessKey);
      trackGalleryEvent({
        eventSlug: slug,
        eventId: event?.id,
        mediaId: media.id,
        action: 'MEDIA_OPEN_DRIVE',
        metadata: { fileName: parseMediaDisplay(media).fileName, source },
      });
    },
    [slug, accessKey, event?.id]
  );

  // Deep-link & browser Back/Forward hydration for ?file=<id>
  useEffect(() => {
    if (!event) return;
    if (!urlFileId) {
      closingFileIdRef.current = null;
      setSelectedMedia(null);
      setDeepLinkLoading(false);
      setDeepLinkError(null);
      setZoomLevel(1);
      setShowViewerInfo(false);
      return;
    }
    if (closingFileIdRef.current !== null && closingFileIdRef.current === urlFileId) {
      // Ignore stale urlFileId during the single frame while window.history.back() finishes
      return;
    }
    if (selectedMedia?.id === urlFileId) {
      setDeepLinkLoading(false);
      setDeepLinkError(null);
      return;
    }

    const localMatch =
      allMedia.find((item) => item.id === urlFileId) ||
      personalMedia.find((item) => item.id === urlFileId);
    if (localMatch) {
      setSelectedMedia(localMatch);
      setDeepLinkLoading(false);
      setDeepLinkError(null);
      setVideoLoadError(null);
      setZoomLevel(1);
      return;
    }

    const ctrl = new AbortController();
    setDeepLinkLoading(true);
    setDeepLinkError(null);
    setVideoLoadError(null);
    getEventMediaItem(event.slug, urlFileId, accessKey, {
      folder: currentFolder || undefined,
      signal: ctrl.signal,
    })
      .then((res) => {
        setSelectedMedia(res.item);
        setDeepLinkNeighbors({ prevId: res.prevId, nextId: res.nextId });
        setZoomLevel(1);
      })
      .catch((err: any) => {
        if (err?.name === 'AbortError') return;
        setDeepLinkError(
          err?.message || (language === 'id' ? 'File tidak ditemukan di acara ini.' : 'File not found in this event.')
        );
      })
      .finally(() => {
        if (!ctrl.signal.aborted) setDeepLinkLoading(false);
      });
    return () => ctrl.abort();
  }, [event, urlFileId, accessKey, currentFolder, allMedia, personalMedia, selectedMedia?.id, language]);

  // Keep tab title synced like Google Drive when viewing a specific file
  useEffect(() => {
    if (typeof document === 'undefined' || !event) return;
    if (selectedMedia) {
      const { fileName } = parseMediaDisplay(selectedMedia);
      document.title = `${fileName} - ${event.title}`;
    } else if (activeTab === 'photobooth') {
      document.title = `Photobooth - ${event.title}`;
    } else if (currentFolder) {
      document.title = `${currentFolder} - ${event.title}`;
    } else {
      document.title = `${event.title} · CAM.`;
    }
  }, [event, selectedMedia, currentFolder, activeTab]);

  // Lock background page scroll cleanly (both <html> and <body> so zero scrollbar strip appears)
  const isViewerOpen = Boolean(selectedMedia || deepLinkLoading || deepLinkError);
  useEffect(() => {
    if (!isViewerOpen || typeof document === 'undefined') return;
    const prevBodyOverflow = document.body.style.overflow;
    const prevHtmlOverflow = document.documentElement.style.overflow;
    document.body.style.overflow = 'hidden';
    document.documentElement.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevBodyOverflow;
      document.documentElement.style.overflow = prevHtmlOverflow;
    };
  }, [isViewerOpen]);

  const navigateLightbox = useCallback(
    (delta: -1 | 1) => {
      if (selectedMediaIndex >= 0) {
        const nextIdx = selectedMediaIndex + delta;
        if (nextIdx >= 0 && nextIdx < activeLightboxList.length) {
          openMediaViewer(activeLightboxList[nextIdx], 'replace');
          // Pre-fetch next progressive scroll batch when approaching the end in Lightbox
          if (
            activeTab === 'all' &&
            delta === 1 &&
            nextIdx >= activeLightboxList.length - 4 &&
            hasMoreRef.current &&
            !loadingMoreRef.current
          ) {
            void fetchMediaBatch(nextPageRef.current, true);
          }
          return;
        }
      }
      // Fallback for cold deep-links outside the currently fetched progressive batch
      const targetId = delta === -1 ? deepLinkNeighbors.prevId : deepLinkNeighbors.nextId;
      if (targetId && typeof window !== 'undefined') {
        const keepPushedFlag = Boolean((window.history.state as any)?.ppFileViewer);
        const nextUrl = buildEventUrl({ file: targetId });
        window.history.replaceState({ ppFileViewer: keepPushedFlag, fileId: targetId }, '', nextUrl);
      }
    },
    [selectedMediaIndex, activeLightboxList, activeTab, fetchMediaBatch, openMediaViewer, deepLinkNeighbors, buildEventUrl]
  );

  // Keyboard navigation in Full-Screen Drive Viewer (Esc, Arrows, Zoom +/-/0, Info i)
  useEffect(() => {
    if (!isViewerOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT')) {
        return;
      }
      if (e.key === 'Escape') {
        if (showViewerInfo) {
          setShowViewerInfo(false);
        } else {
          closeMediaViewer();
        }
      } else if (e.key === 'ArrowRight') {
        e.preventDefault();
        navigateLightbox(1);
      } else if (e.key === 'ArrowLeft') {
        e.preventDefault();
        navigateLightbox(-1);
      } else if ((e.key === '+' || e.key === '=') && selectedMedia?.type !== 'VIDEO') {
        e.preventDefault();
        applyViewerZoom(zoomLevel + 0.5, 'keyboard');
      } else if (e.key === '-' && selectedMedia?.type !== 'VIDEO') {
        e.preventDefault();
        applyViewerZoom(zoomLevel - 0.5, 'keyboard');
      } else if (e.key === '0' && selectedMedia?.type !== 'VIDEO') {
        e.preventDefault();
        applyViewerZoom(1, 'keyboard');
      } else if (e.key.toLowerCase() === 'i' && selectedMedia) {
        e.preventDefault();
        setShowViewerInfo((v) => {
          if (!v) {
            trackGalleryEvent({
              eventSlug: slug,
              eventId: event?.id,
              mediaId: selectedMedia.id,
              action: 'MEDIA_INFO_OPEN',
              metadata: { trigger: 'keyboard' },
            });
          }
          return !v;
        });
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isViewerOpen, showViewerInfo, selectedMedia, navigateLightbox, closeMediaViewer]);

  // Google Drive Explorer Selection, Context Menu, Hold/Long-Press, Marquee Drag & Shortcuts
  const selectedMediaItems = useMemo(
    () => activeLightboxList.filter((item) => selectedIds.includes(item.id)),
    [activeLightboxList, selectedIds]
  );

  const openMediaViewerWithInfo = useCallback(
    (media: MediaItem) => {
      openMediaViewer(media, 'push');
      setShowViewerInfo(true);
      trackGalleryEvent({
        eventSlug: slug,
        eventId: event?.id,
        mediaId: media.id,
        action: 'MEDIA_INFO_OPEN',
        metadata: { trigger: 'menu' },
      });
    },
    [openMediaViewer, slug, event?.id]
  );

  const handleCopySelectedLinks = useCallback(
    async (explicitItems?: MediaItem[]) => {
      if (typeof window === 'undefined') return;
      const targets = explicitItems && explicitItems.length > 0 ? explicitItems : selectedMediaItems;
      if (targets.length === 0) return;
      const urls = targets.map((item) => `${window.location.origin}${buildEventUrl({ file: item.id })}`);
      try {
        await navigator.clipboard.writeText(urls.join('\n'));
        trackGalleryEvent({
          eventSlug: slug,
          eventId: event?.id,
          mediaId: targets.length === 1 ? targets[0].id : null,
          action: 'MEDIA_COPY_LINK',
          metadata: {
            count: targets.length,
            fileName: targets.length === 1 ? parseMediaDisplay(targets[0]).fileName : undefined,
          },
        });
        if (targets.length === 1) {
          const singleId = targets[0].id;
          setCopiedFileId(singleId);
          window.setTimeout(() => {
            setCopiedFileId((curr) => (curr === singleId ? null : curr));
          }, 2200);
          showDriveToast(language === 'id' ? 'Link file disalin ke clipboard' : 'File link copied to clipboard');
        } else {
          showDriveToast(
            language === 'id'
              ? `${targets.length} link file disalin ke clipboard`
              : `${targets.length} file links copied to clipboard`
          );
        }
      } catch {}
    },
    [selectedMediaItems, buildEventUrl, showDriveToast, language]
  );

  const handleDownloadSelectedItems = useCallback(
    (explicitSingle?: MediaItem) => {
      if (explicitSingle) {
        trackSingleMediaDownload(explicitSingle, 'selection');
        const href = explicitSingle.driveDownloadUrl || getMediaOriginalDownloadUrl(explicitSingle.id, accessKey);
        window.open(href, '_blank', 'noopener,noreferrer');
        return;
      }
      if (selectedIds.length === 1 && selectedMediaItems[0]) {
        const m = selectedMediaItems[0];
        trackSingleMediaDownload(m, 'selection-bar');
        const href = m.driveDownloadUrl || getMediaOriginalDownloadUrl(m.id, accessKey);
        window.open(href, '_blank', 'noopener,noreferrer');
        return;
      }
      if (selectedIds.length > 1) {
        void handleDownloadZip();
      }
    },
    [selectedIds, selectedMediaItems, accessKey, trackSingleMediaDownload]
  );

  const selectMediaItem = useCallback(
    (
      media: MediaItem,
      opts?: { ctrlKey?: boolean; metaKey?: boolean; shiftKey?: boolean; toggleOnly?: boolean }
    ) => {
      const list = activeLightboxList;
      if (opts?.shiftKey && selectionAnchorId !== null) {
        const anchorIdx = list.findIndex((i) => i.id === selectionAnchorId);
        const targetIdx = list.findIndex((i) => i.id === media.id);
        if (anchorIdx >= 0 && targetIdx >= 0) {
          const start = Math.min(anchorIdx, targetIdx);
          const end = Math.max(anchorIdx, targetIdx);
          const rangeIds = list.slice(start, end + 1).map((i) => i.id);
          setSelectedIds((prev) =>
            opts.ctrlKey || opts.metaKey ? Array.from(new Set([...prev, ...rangeIds])) : rangeIds
          );
          setFocusedMediaId(media.id);
          return;
        }
      }
      if (opts?.ctrlKey || opts?.metaKey || opts?.toggleOnly) {
        setSelectedIds((prev) =>
          prev.includes(media.id) ? prev.filter((id) => id !== media.id) : [...prev, media.id]
        );
        setSelectionAnchorId(media.id);
        setFocusedMediaId(media.id);
        return;
      }
      setSelectedIds([media.id]);
      setSelectionAnchorId(media.id);
      setFocusedMediaId(media.id);
    },
    [activeLightboxList, selectionAnchorId]
  );

  const openDriveContextMenu = useCallback(
    (media: MediaItem, clientX: number, clientY: number, forceSheet = false) => {
      setSelectedIds((prev) => (prev.includes(media.id) ? prev : [media.id]));
      setSelectionAnchorId(media.id);
      setFocusedMediaId(media.id);
      const isNarrow = typeof window !== 'undefined' && window.innerWidth < 640;
      const mode: 'popover' | 'sheet' = forceSheet || isNarrow ? 'sheet' : 'popover';
      let x = clientX;
      let y = clientY;
      if (typeof window !== 'undefined' && mode === 'popover') {
        const menuW = 252;
        const menuH = 385;
        x = Math.max(12, Math.min(clientX, window.innerWidth - menuW - 12));
        y = Math.max(12, Math.min(clientY, window.innerHeight - menuH - 12));
      }
      setContextMenu({ media, x, y, mode });
    },
    []
  );

  const cancelLongPress = useCallback(() => {
    if (longPressTimerRef.current) {
      window.clearTimeout(longPressTimerRef.current);
      longPressTimerRef.current = null;
    }
    longPressOriginRef.current = null;
  }, []);

  const startLongPress = useCallback(
    (media: MediaItem, e: React.PointerEvent) => {
      if (e.pointerType === 'mouse' && e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('button, input, select')) return;
      cancelLongPress();
      longPressTriggeredRef.current = false;
      const startX = e.clientX;
      const startY = e.clientY;
      const isTouch = e.pointerType === 'touch';
      longPressOriginRef.current = { x: startX, y: startY };
      longPressTimerRef.current = window.setTimeout(() => {
        longPressTriggeredRef.current = true;
        longPressTimerRef.current = null;
        try {
          if (typeof navigator !== 'undefined' && typeof navigator.vibrate === 'function') {
            navigator.vibrate(18);
          }
        } catch {}
        openDriveContextMenu(media, startX, startY, isTouch);
      }, 420);
    },
    [cancelLongPress, openDriveContextMenu]
  );

  const moveLongPress = useCallback(
    (e: React.PointerEvent) => {
      if (!longPressOriginRef.current || !longPressTimerRef.current) return;
      const dx = Math.abs(e.clientX - longPressOriginRef.current.x);
      const dy = Math.abs(e.clientY - longPressOriginRef.current.y);
      if (dx > 10 || dy > 10) {
        cancelLongPress();
      }
    },
    [cancelLongPress]
  );

  const handleDriveItemClick = useCallback(
    (media: MediaItem, e: React.MouseEvent) => {
      if (longPressTriggeredRef.current) {
        longPressTriggeredRef.current = false;
        e.preventDefault();
        e.stopPropagation();
        return;
      }
      if (contextMenu) setContextMenu(null);
      const isCoarsePointer =
        typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(pointer: coarse)').matches;
      if (isCoarsePointer) {
        // Mobile Google Drive behavior: 1 tap opens preview; once selection mode is active, 1 tap toggles selection
        if (selectedIds.length > 0) {
          e.preventDefault();
          selectMediaItem(media, { toggleOnly: true });
        } else {
          e.preventDefault();
          openMediaViewer(media);
        }
        return;
      }
      // Desktop Google Drive behavior: click selects (Ctrl/Cmd toggles, Shift range-selects), double-click opens
      e.preventDefault();
      selectMediaItem(media, { ctrlKey: e.ctrlKey, metaKey: e.metaKey, shiftKey: e.shiftKey });
    },
    [contextMenu, selectedIds.length, selectMediaItem, openMediaViewer]
  );

  // Close desktop context menu on resize; lock body scroll & reset drag offset for mobile sheet
  useEffect(() => {
    setSheetDragY(0);
    setSheetDragging(false);
    sheetDragRef.current = null;
    if (!contextMenu) return;
    if (contextMenu.mode === 'popover') {
      const onClose = () => setContextMenu(null);
      window.addEventListener('resize', onClose);
      return () => window.removeEventListener('resize', onClose);
    }
    if (typeof document !== 'undefined') {
      const prevOverflow = document.body.style.overflow;
      document.body.style.overflow = 'hidden';
      return () => {
        document.body.style.overflow = prevOverflow;
      };
    }
  }, [contextMenu]);

  const dismissBottomSheet = useCallback(() => {
    setSheetDragging(false);
    setSheetDragY(420);
    window.setTimeout(() => {
      setContextMenu(null);
      setSheetDragY(0);
    }, 170);
  }, []);

  const handleSheetHandlePointerDown = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const target = e.target as HTMLElement | null;
    if (target?.closest('button, a')) return;
    sheetDragRef.current = { startY: e.clientY, startTime: performance.now(), active: true };
    setSheetDragging(true);
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {}
  }, []);

  const handleSheetHandlePointerMove = useCallback((e: React.PointerEvent<HTMLDivElement>) => {
    const st = sheetDragRef.current;
    if (!st || !st.active) return;
    const dy = e.clientY - st.startY;
    if (dy >= 0) {
      setSheetDragY(dy);
    } else {
      // Smooth elastic resistance when pulling slightly upward
      setSheetDragY(Math.max(-28, dy * 0.22));
    }
  }, []);

  const handleSheetDragRelease = useCallback(
    (endClientY: number) => {
      const st = sheetDragRef.current;
      if (!st || !st.active) return;
      const dy = endClientY - st.startY;
      const dt = Math.max(1, performance.now() - st.startTime);
      const velocity = dy / dt;
      sheetDragRef.current = null;
      if (dy > 85 || (dy > 28 && velocity > 0.42)) {
        dismissBottomSheet();
      } else {
        setSheetDragging(false);
        setSheetDragY(0);
      }
    },
    [dismissBottomSheet]
  );

  const handleSheetBodyTouchStart = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    if (e.touches.length !== 1) return;
    const scrollEl = sheetScrollRef.current;
    if (scrollEl && scrollEl.scrollTop > 2) {
      sheetDragRef.current = null;
      return;
    }
    sheetDragRef.current = {
      startY: e.touches[0].clientY,
      startTime: performance.now(),
      active: false,
    };
  }, []);

  const handleSheetBodyTouchMove = useCallback((e: React.TouchEvent<HTMLDivElement>) => {
    const st = sheetDragRef.current;
    if (!st || e.touches.length !== 1) return;
    const scrollEl = sheetScrollRef.current;
    const dy = e.touches[0].clientY - st.startY;
    if (!st.active) {
      if (dy > 6 && (!scrollEl || scrollEl.scrollTop <= 2)) {
        st.active = true;
        setSheetDragging(true);
      } else if (dy < -6) {
        // User wants to scroll list contents upward
        sheetDragRef.current = null;
        return;
      }
    }
    if (st.active) {
      if (dy >= 0) {
        setSheetDragY(dy);
      } else {
        setSheetDragY(Math.max(-22, dy * 0.2));
      }
    }
  }, []);

  const handleSheetBodyTouchEnd = useCallback(
    (e: React.TouchEvent<HTMLDivElement>) => {
      const st = sheetDragRef.current;
      if (!st) return;
      if (!st.active) {
        sheetDragRef.current = null;
        return;
      }
      const endY = e.changedTouches[0]?.clientY ?? st.startY;
      handleSheetDragRelease(endY);
    },
    [handleSheetDragRelease]
  );

  // Desktop Rubber-Band (Marquee) Drag-to-Select inside Grid/List container
  useEffect(() => {
    const onPointerMove = (e: PointerEvent) => {
      const st = marqueeRef.current;
      if (!st) return;
      const dx = Math.abs(e.clientX - st.startX);
      const dy = Math.abs(e.clientY - st.startY);
      if (!st.active && (dx > 8 || dy > 8)) {
        st.active = true;
      }
      if (!st.active) return;

      const left = Math.min(st.startX, e.clientX);
      const top = Math.min(st.startY, e.clientY);
      const width = Math.abs(e.clientX - st.startX);
      const height = Math.abs(e.clientY - st.startY);
      setMarqueeRect({ left, top, width, height });

      const container = filesGridRef.current;
      if (!container) return;
      const cards = container.querySelectorAll<HTMLElement>('[data-drive-media-id]');
      const hitIds: number[] = [];
      const right = left + width;
      const bottom = top + height;
      cards.forEach((el) => {
        const rect = el.getBoundingClientRect();
        const intersects = !(rect.right < left || rect.left > right || rect.bottom < top || rect.top > bottom);
        if (intersects) {
          const id = parseInt(el.dataset.driveMediaId || '', 10);
          if (!Number.isNaN(id)) hitIds.push(id);
        }
      });
      if (st.additive) {
        setSelectedIds(Array.from(new Set([...st.initialIds, ...hitIds])));
      } else {
        setSelectedIds(hitIds);
      }
    };

    const onPointerUp = () => {
      if (marqueeRef.current) {
        if (marqueeRef.current.active) {
          marqueeJustFinishedRef.current = true;
          window.setTimeout(() => {
            marqueeJustFinishedRef.current = false;
          }, 80);
        }
        marqueeRef.current = null;
        setMarqueeRect(null);
      }
    };

    window.addEventListener('pointermove', onPointerMove);
    window.addEventListener('pointerup', onPointerUp);
    window.addEventListener('pointercancel', onPointerUp);
    return () => {
      window.removeEventListener('pointermove', onPointerMove);
      window.removeEventListener('pointerup', onPointerUp);
      window.removeEventListener('pointercancel', onPointerUp);
    };
  }, []);

  const handleGridMarqueeStart = useCallback(
    (e: React.PointerEvent) => {
      if (e.pointerType !== 'mouse' || e.button !== 0) return;
      const target = e.target as HTMLElement | null;
      if (target?.closest('[data-drive-media-id], button, a, input, select')) return;
      marqueeRef.current = {
        startX: e.clientX,
        startY: e.clientY,
        additive: e.ctrlKey || e.metaKey,
        initialIds: selectedIds,
        active: false,
      };
    },
    [selectedIds]
  );

  // Google Drive Explorer Keyboard Shortcuts (Ctrl+A, Esc, Enter/Space, Arrows, Ctrl+C, I, /, V)
  useEffect(() => {
    if (isViewerOpen || showAuthModal || showSelfieModal || exportModalOpen || activeTab === 'photobooth') return;
    const onKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      const isEditable =
        target &&
        (target.tagName === 'INPUT' ||
          target.tagName === 'TEXTAREA' ||
          target.tagName === 'SELECT' ||
          target.isContentEditable);

      if (isEditable) {
        if (e.key === 'Escape' && target) {
          (target as HTMLElement).blur();
        }
        return;
      }

      const keyLower = e.key.toLowerCase();

      // Ctrl+A / Cmd+A -> Select all loaded items (exact Google Drive shortcut!)
      if ((e.ctrlKey || e.metaKey) && keyLower === 'a') {
        if (activeLightboxList.length > 0) {
          e.preventDefault();
          const allIds = activeLightboxList.map((m) => m.id);
          setSelectedIds(allIds);
          setSelectionAnchorId(allIds[0] ?? null);
          setFocusedMediaId(allIds[0] ?? null);
          showDriveToast(
            language === 'id'
              ? `${allIds.length} item dipilih (Esc untuk batal)`
              : `${allIds.length} items selected (Esc to clear)`
          );
        }
        return;
      }

      // Ctrl+C / Cmd+C -> Copy direct per-file URL(s) of selected items
      if ((e.ctrlKey || e.metaKey) && keyLower === 'c') {
        const textSelection = typeof window !== 'undefined' ? window.getSelection()?.toString() : '';
        if (!textSelection && selectedIds.length > 0) {
          e.preventDefault();
          void handleCopySelectedLinks();
        }
        return;
      }

      // Escape -> Close context menu, or clear selection
      if (e.key === 'Escape') {
        if (contextMenu) {
          e.preventDefault();
          setContextMenu(null);
        } else if (selectedIds.length > 0) {
          e.preventDefault();
          setSelectedIds([]);
          setFocusedMediaId(null);
        }
        return;
      }

      // '/' -> Focus Drive search bar
      if (e.key === '/' && !e.ctrlKey && !e.metaKey && !e.altKey && activeTab === 'all') {
        e.preventDefault();
        searchInputRef.current?.focus();
        searchInputRef.current?.select();
        return;
      }

      // 'v' -> Toggle Grid / List view
      if (keyLower === 'v' && !e.ctrlKey && !e.metaKey && !e.altKey && activeTab === 'all') {
        e.preventDefault();
        const nextMode = viewMode === 'grid' ? 'list' : 'grid';
        handleSetViewMode(nextMode);
        showDriveToast(
          language === 'id'
            ? nextMode === 'grid'
              ? 'Tampilan Petak (Grid)'
              : 'Tampilan Daftar (List)'
            : nextMode === 'grid'
            ? 'Grid layout'
            : 'List layout'
        );
        return;
      }

      // 'i' -> Open Detail File panel for selected item
      if (keyLower === 'i' && !e.ctrlKey && !e.metaKey && !e.altKey && selectedMediaItems.length === 1) {
        e.preventDefault();
        setContextMenu(null);
        openMediaViewerWithInfo(selectedMediaItems[0]);
        return;
      }

      // Enter / Space -> Open focused or first selected file in Full-Screen Drive Viewer
      if ((e.key === 'Enter' || e.key === ' ') && !e.ctrlKey && !e.metaKey && !e.altKey) {
        const focusTarget =
          (focusedMediaId ? activeLightboxList.find((m) => m.id === focusedMediaId) : null) ||
          selectedMediaItems[0];
        if (focusTarget) {
          e.preventDefault();
          setContextMenu(null);
          openMediaViewer(focusTarget);
        }
        return;
      }

      // Arrow keys -> Navigate & Shift+Arrow extend selection in Grid / List!
      if (['ArrowRight', 'ArrowLeft', 'ArrowDown', 'ArrowUp'].includes(e.key) && activeLightboxList.length > 0) {
        e.preventDefault();
        setContextMenu(null);
        let cols = 1;
        if (viewMode === 'grid' && filesGridRef.current) {
          const cards = Array.from(filesGridRef.current.querySelectorAll<HTMLElement>('[data-drive-media-id]'));
          if (cards.length >= 2) {
            const firstTop = cards[0].offsetTop;
            const firstRowCount = cards.filter((c) => Math.abs(c.offsetTop - firstTop) < 8).length;
            if (firstRowCount > 0) cols = firstRowCount;
          }
        }
        const currentId = focusedMediaId ?? selectedIds[selectedIds.length - 1] ?? null;
        const currIdx = currentId !== null ? activeLightboxList.findIndex((m) => m.id === currentId) : -1;
        let nextIdx = currIdx < 0 ? 0 : currIdx;
        if (e.key === 'ArrowRight') nextIdx = Math.min(activeLightboxList.length - 1, currIdx < 0 ? 0 : currIdx + 1);
        else if (e.key === 'ArrowLeft') nextIdx = Math.max(0, currIdx < 0 ? 0 : currIdx - 1);
        else if (e.key === 'ArrowDown') nextIdx = Math.min(activeLightboxList.length - 1, currIdx < 0 ? 0 : currIdx + cols);
        else if (e.key === 'ArrowUp') nextIdx = Math.max(0, currIdx < 0 ? 0 : currIdx - cols);

        const nextMedia = activeLightboxList[nextIdx];
        if (nextMedia) {
          selectMediaItem(nextMedia, { shiftKey: e.shiftKey });
          const el = filesGridRef.current?.querySelector<HTMLElement>(`[data-drive-media-id="${nextMedia.id}"]`);
          el?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
        }
      }
    };

    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    isViewerOpen,
    showAuthModal,
    showSelfieModal,
    exportModalOpen,
    activeLightboxList,
    selectedIds,
    selectedMediaItems,
    focusedMediaId,
    contextMenu,
    activeTab,
    viewMode,
    language,
    showDriveToast,
    handleCopySelectedLinks,
    openMediaViewer,
    openMediaViewerWithInfo,
    selectMediaItem,
  ]);

  const folderBreadcrumbs = useMemo(() => {
    if (!currentFolder) return [];
    const parts = currentFolder.split('/').filter(Boolean);
    return parts.map((segment, idx) => ({
      name: segment,
      path: parts.slice(0, idx + 1).join('/'),
    }));
  }, [currentFolder]);

  const handleCopyLink = async () => {
    if (typeof window === 'undefined') return;
    try { await navigator.clipboard.writeText(window.location.href); } catch { setCopied(false); return; }
    setCopied(true);
    trackGalleryEvent({
      eventSlug: slug,
      eventId: event?.id,
      action: 'MEDIA_SHARE',
      metadata: { folder: currentFolder || undefined },
    });
    setTimeout(() => setCopied(false), 2500);
  };

  const handleOpenBooth = () => {
    if (user) {
      setShowSelfieModal(true);
    } else {
      setShowAuthModal(true);
    }
  };

  const formatDate = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString(language === 'id' ? 'id-ID' : 'en-GB', {
        day: 'numeric',
        month: 'long',
        year: 'numeric',
      });
    } catch {
      return isoString;
    }
  };

  if (loading) {
    return (
      <div className="min-h-screen bg-[#FAF7F0] dark:bg-[#131314] text-[#2B2B2B] dark:text-[#E3E3E3] flex flex-col">
        <Navbar user={user} onOpenAuth={() => setShowAuthModal(true)} onOpenSelfie={handleOpenBooth} />
        <StudioLoader
          variant="section"
          className="py-24"
          label={t("Loading your event…")}
          caption="PowerPlay 3.0 · CAM."
        />
      </div>
    );
  }

  if (error || !event) {
    const isPrivateDenied = error && (
      error.toLowerCase().includes('private') ||
      error.toLowerCase().includes('invitation') ||
      error.toLowerCase().includes('forbidden') ||
      error.toLowerCase().includes('access denied') ||
      error.toLowerCase().includes('unlisted')
    );
    return (
      <div className="min-h-screen bg-[#FAF7F0] dark:bg-[#131314] text-[#2B2B2B] dark:text-[#E3E3E3] flex flex-col">
        <Navbar user={user} onOpenAuth={() => setShowAuthModal(true)} onOpenSelfie={handleOpenBooth} />
        <main className="flex-1 max-w-xl w-full mx-auto px-4 sm:px-6 py-20 text-center">
          <div className="bg-white dark:bg-[#1E1F22] rounded-3xl border border-[#2B2B2B]/10 dark:border-white/10 overflow-hidden shadow-[0_18px_40px_-22px_rgba(24,34,52,0.14)]">
            <div className="pp-palette-bar" aria-hidden="true" />
            <div className="p-8 sm:p-10">
              <div className="w-14 h-14 rounded-2xl bg-red-50 dark:bg-red-500/15 text-[#D12730] dark:text-[#F28B82] flex items-center justify-center mx-auto mb-5">
                <Lock size={24} />
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold mb-3 text-[#1E2D4D] dark:text-[#E3E3E3] tracking-tight">
                {isPrivateDenied ? (language === 'id' ? 'Acara Khusus Undangan' : 'Private Event') : t("Event not found")}
              </h1>
              <p className="text-sm text-[#5C6573] dark:text-[#9AA0A6] mb-7 leading-relaxed">
                {isPrivateDenied
                  ? (language === 'id'
                      ? 'Acara ini bersifat tertutup. Hanya anggota yang menerima undangan dan masuk dengan email terdaftar yang dapat melihat foto atau mencari wajah.'
                      : 'This event is private. Only invited members signed in with their invited email address can view gallery photos or search faces.')
                  : (error || t("We could not find this event."))}
              </p>
              <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                {!user && isPrivateDenied && (
                  <button
                    onClick={() => setShowAuthModal(true)}
                    className="w-full sm:w-auto px-5 py-2.5 bg-[#425D9A] hover:bg-[#354C82] text-white rounded-xl text-sm font-semibold transition-colors cursor-pointer"
                  >
                    {t("Sign in to your account")}
                  </button>
                )}
                <Link
                  href="/events"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-white dark:bg-[#282A2E] border border-[#2B2B2B]/15 dark:border-white/15 text-[#2B2B2B] dark:text-[#E3E3E3] hover:bg-[#FAF7F0] dark:hover:bg-[#33363C] rounded-xl text-sm font-semibold transition-colors"
                >
                  <ArrowLeft size={15} /> {t("View all events")}
                </Link>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-[#FAF7F0] dark:bg-[#131314] text-[#2B2B2B] dark:text-[#E3E3E3] flex flex-col font-sans transition-colors duration-200 overflow-x-clip">
      <Navbar user={user} onOpenAuth={() => setShowAuthModal(true)} onOpenSelfie={handleOpenBooth} />

      {/* Clean Full-Width Subtle Breadcrumb */}
      <div className="border-b border-[#2B2B2B]/10 dark:border-white/10 bg-white/75 dark:bg-[#1B1C1F]">
        <div className="w-full px-3 sm:px-5 py-2 flex items-center justify-between gap-2 text-xs text-[#5C6573] dark:text-[#9AA0A6] overflow-x-auto">
          <div className="flex items-center gap-2 min-w-0">
            <Link href="/" className="hover:text-[#425D9A] dark:hover:text-[#8AB4F8] font-medium transition-colors whitespace-nowrap">{t("Home")}</Link>
            <ChevronRight size={13} className="text-[#5C6573]/50 dark:text-[#9AA0A6]/50 shrink-0" />
            <Link href="/events" className="hover:text-[#425D9A] dark:hover:text-[#8AB4F8] font-medium transition-colors whitespace-nowrap">{t("Events")}</Link>
            <ChevronRight size={13} className="text-[#5C6573]/50 dark:text-[#9AA0A6]/50 shrink-0" />
            <span className="text-[#1E2D4D] dark:text-[#E3E3E3] font-semibold truncate">{event.title}</span>
          </div>
          <div className="hidden lg:flex items-center gap-3 text-[11px] text-[#5F6368] dark:text-[#9AA0A6] shrink-0">
            <span className="inline-flex items-center gap-1">
              <Calendar size={12} className="text-[#D12730] dark:text-[#F28B82]" />
              <span>{formatDate(event.date)}</span>
            </span>
            {event.location && (
              <span className="inline-flex items-center gap-1">
                <MapPin size={12} className="text-[#425D9A] dark:text-[#8AB4F8]" />
                <span>{event.location}</span>
              </span>
            )}
          </div>
        </div>
      </div>

      {/* Invitation Acceptance Banner */}
      {inviteToken && (
        <div className="bg-[#FFD100]/20 border-b border-[#FFD100]/50 py-3 px-4 sm:px-6">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs sm:text-sm">
            <div className="flex items-center gap-2 text-[#1E2D4D] font-medium">
              <Mail className="w-4 h-4 text-[#425D9A] shrink-0" />
              <span>
                {language === 'id'
                  ? 'Anda memiliki tautan undangan untuk acara ini.'
                  : 'You have an invitation link for this event.'}
              </span>
            </div>
            {user ? (
              <button
                onClick={handleAcceptInvite}
                disabled={acceptingInvite}
                className="px-4 py-2 bg-[#425D9A] hover:bg-[#354C82] disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5 shrink-0 cursor-pointer"
              >
                <UserCheck size={14} />
                <span>{acceptingInvite ? t("Processing…") : t("Accept Invitation")}</span>
              </button>
            ) : (
              <button
                onClick={() => setShowAuthModal(true)}
                className="px-4 py-2 bg-[#425D9A] hover:bg-[#354C82] text-white rounded-xl text-xs font-semibold transition-colors shrink-0 cursor-pointer"
              >
                {t("Sign in with invited email")}
              </button>
            )}
          </div>
          {inviteFeedback && (
            <div className={`max-w-7xl mx-auto mt-2 text-xs font-semibold ${inviteFeedback.error ? 'text-[#D12730]' : 'text-emerald-700'}`}>
              {inviteFeedback.message}
            </div>
          )}
        </div>
      )}

      {/* QR Session Claim Banner */}
      {claimToken && (
        <div className="bg-[#425D9A]/8 border-b border-[#425D9A]/15 py-3.5 px-4 sm:px-6">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-3 text-[#1E2D4D]">
              <div className="w-9 h-9 rounded-xl bg-[#425D9A] text-[#FFD100] flex items-center justify-center shrink-0">
                <Sparkles size={16} />
              </div>
              <div>
                <p className="font-bold text-[#1E2D4D] text-sm">
                  {language === 'id'
                    ? 'Foto Photobooth Terdeteksi dari QR Code'
                    : 'Photobooth Session Detected from QR Code'}
                </p>
                <p className="text-xs text-[#5C6573] mt-0.5">
                  {claimResolved?.alreadyClaimed
                    ? (language === 'id'
                        ? 'Sesi foto ini telah diklaim sebelumnya.'
                        : 'This photo session has already been claimed.')
                    : (language === 'id'
                        ? 'Unduh langsung atau klaim sesi ini ke akun Anda untuk menyimpannya.'
                        : 'Download directly or claim this session to your profile.')}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 shrink-0">
              {claimResolved?.media?.previewUrl && (
                <a
                  href={`${API_BASE}${claimResolved.media.previewUrl}`}
                  download={`cam-booth-${claimToken.substring(0, 8)}.png`}
                  className="px-3.5 py-2 bg-white border border-[#2B2B2B]/14 hover:bg-[#FAF7F0] text-[#2B2B2B] rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5"
                >
                  <Download size={14} />
                  <span>{t("Direct Download")}</span>
                </a>
              )}

              {!claimResolved?.alreadyClaimed && (
                <button
                  onClick={handleClaimSession}
                  disabled={claiming || claimLoading}
                  className="px-4 py-2 bg-[#425D9A] hover:bg-[#354C82] disabled:opacity-50 text-white rounded-xl text-xs font-semibold transition-colors flex items-center gap-1.5 cursor-pointer"
                >
                  <ShieldCheck size={14} />
                  <span>{claiming ? t("Claiming…") : t("Claim to My Account")}</span>
                </button>
              )}
            </div>
          </div>

          {claimFeedback && (
            <div
              className={`max-w-7xl mx-auto mt-2.5 p-3 rounded-xl border text-xs font-medium flex items-center justify-between ${
                claimFeedback.error ? 'bg-red-50 border-red-200 text-red-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
              }`}
            >
              <span>{claimFeedback.message}</span>
              <button onClick={() => setClaimFeedback(null)} className="underline font-semibold ml-2">
                {t("Dismiss")}
              </button>
            </div>
          )}
        </div>
      )}

      {/* FULL-WIDTH GOOGLE DRIVE APP SHELL (Left Drive Sidebar + Edge-to-Edge Search & White Canvas) */}
      <main className="flex-1 w-full px-2.5 sm:px-4 lg:px-5 py-3 pb-24 flex flex-col lg:flex-row gap-4 items-start">
        {/* AUTHENTIC GOOGLE DRIVE LEFT SIDEBAR (Desktop lg+) */}
        <aside className="hidden lg:flex lg:w-[236px] xl:w-[248px] shrink-0 flex-col gap-3 sticky top-[76px] max-h-[calc(100vh-92px)] overflow-y-auto pr-0.5">
          {/* Elevated Drive Primary Button (mirrors Google Drive "+ New") */}
          <button
            type="button"
            onClick={handleOpenBooth}
            className="w-full rounded-2xl bg-white dark:bg-[#282A2E] hover:bg-[#F5EFE2] dark:hover:bg-[#33363C] active:scale-[0.99] border border-[#2B2B2B]/15 dark:border-white/10 shadow-[0_2px_10px_-2px_rgba(24,34,52,0.16)] dark:shadow-[0_4px_16px_-4px_rgba(0,0,0,0.45)] px-4 py-3 flex items-center gap-2.5 text-[13px] font-bold text-[#84254F] dark:text-[#F7C65B] transition-all cursor-pointer"
          >
            <span className="w-7 h-7 rounded-xl bg-[#84254F]/15 dark:bg-[#F7C65B]/15 text-[#84254F] dark:text-[#F7C65B] flex items-center justify-center shrink-0">
              <Sparkles size={15} />
            </span>
            <span className="truncate">{language === 'id' ? 'Cari Foto Wajah' : 'Find My Face'}</span>
          </button>

          {/* Drive Navigation List */}
          <nav aria-label="Event Drive navigation" className="space-y-0.5 text-[13px]">
            <button
              type="button"
              onClick={() => {
                setFavoritesOnly(false);
                setMediaTypeFilter('ALL');
                switchMainTab('all', { folder: '' });
              }}
              className={`w-full px-3.5 py-2 rounded-full flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                activeTab === 'all' && !currentFolder && !favoritesOnly && mediaTypeFilter === 'ALL'
                  ? 'bg-[#C2E7FF]/80 dark:bg-[#004A77] text-[#001D35] dark:text-[#C2E7FF] font-bold'
                  : 'text-[#444746] dark:text-[#C4C7C5] hover:bg-black/5 dark:hover:bg-white/10 font-medium'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <HardDrive size={16} className="shrink-0" />
                <span className="truncate">{language === 'id' ? 'Drive Acara' : 'Event Drive'}</span>
              </span>
              <span className="text-[11px] font-mono opacity-75">{event.mediaCount || 0}</span>
            </button>

            {/* Folder Tree directly under Drive Acara */}
            {(rootFolders.length > 0 ? rootFolders : folders).length > 0 && (
              <div className="pl-4 space-y-0.5 pt-0.5">
                {(rootFolders.length > 0 ? rootFolders : folders).map((fld) => {
                  const isActiveFolder = activeTab === 'all' && currentFolder.toLowerCase() === fld.path.toLowerCase();
                  return (
                    <a
                      key={fld.path}
                      href={buildEventUrl({ folder: fld.path, file: null, tab: 'all' })}
                      onClick={(e) => {
                        if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                          e.preventDefault();
                          setActiveTab('all');
                          setSelectedBoothKey(null);
                          setFavoritesOnly(false);
                          navigateToFolder(fld.path);
                        }
                      }}
                      className={`w-full px-3 py-1.5 rounded-full flex items-center justify-between gap-2 text-[12.5px] transition-colors ${
                        isActiveFolder
                          ? 'bg-[#C2E7FF]/80 dark:bg-[#004A77] text-[#001D35] dark:text-[#C2E7FF] font-bold'
                          : 'text-[#444746] dark:text-[#C4C7C5] hover:bg-black/5 dark:hover:bg-white/10 font-medium'
                      }`}
                    >
                      <span className="flex items-center gap-2 min-w-0">
                        <Folder size={14} className="shrink-0 text-[#174C48] dark:text-[#8BEBD3] fill-[#174C48]/75 dark:fill-[#8BEBD3]/75" />
                        <span className="truncate">{fld.name}</span>
                      </span>
                      <span className="text-[10.5px] font-mono opacity-70">{fld.totalCount}</span>
                    </a>
                  );
                })}
              </div>
            )}

            <button
              type="button"
              onClick={() => switchMainTab('photobooth')}
              className={`w-full px-3.5 py-2 rounded-full flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                activeTab === 'photobooth'
                  ? 'bg-[#FBE7EB] dark:bg-[#84254F]/40 text-[#84254F] dark:text-[#F8BBD0] font-bold'
                  : 'text-[#444746] dark:text-[#C4C7C5] hover:bg-black/5 dark:hover:bg-white/10 font-medium'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Camera size={16} className="shrink-0 text-[#84254F] dark:text-[#F48FB1]" />
                <span className="truncate">Photobooth</span>
              </span>
              <span className="text-[11px] font-mono opacity-75">
                {photoboothCount ?? event.photoboothCount ?? 0}
              </span>
            </button>

            <button
              type="button"
              onClick={() => switchMainTab('personal')}
              className={`w-full px-3.5 py-2 rounded-full flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                activeTab === 'personal'
                  ? 'bg-[#FBE7EB] dark:bg-[#84254F]/35 text-[#84254F] dark:text-[#F8BBD0] font-bold'
                  : 'text-[#444746] dark:text-[#C4C7C5] hover:bg-black/5 dark:hover:bg-white/10 font-medium'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Sparkles size={16} className="shrink-0 text-[#84254F] dark:text-[#F48FB1]" />
                <span className="truncate">{language === 'id' ? 'Foto Wajah Saya' : 'My Face'}</span>
              </span>
              <span className="text-[11px] font-mono opacity-75">{personalMedia.length}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setFavoritesOnly(false);
                setMediaTypeFilter('PHOTO');
                switchMainTab('all', { folder: currentFolder });
              }}
              className={`w-full px-3.5 py-2 rounded-full flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                activeTab === 'all' && !favoritesOnly && mediaTypeFilter === 'PHOTO'
                  ? 'bg-[#C2E7FF]/80 dark:bg-[#004A77] text-[#001D35] dark:text-[#C2E7FF] font-bold'
                  : 'text-[#444746] dark:text-[#C4C7C5] hover:bg-black/5 dark:hover:bg-white/10 font-medium'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <ImageIcon size={16} className="shrink-0 text-[#D93025] dark:text-[#F28B82]" />
                <span className="truncate">{language === 'id' ? 'Semua Foto' : 'All Photos'}</span>
              </span>
              <span className="text-[11px] font-mono opacity-75">{event.photosCount || 0}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setFavoritesOnly(false);
                setMediaTypeFilter('VIDEO');
                switchMainTab('all', { folder: currentFolder });
              }}
              className={`w-full px-3.5 py-2 rounded-full flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                activeTab === 'all' && !favoritesOnly && mediaTypeFilter === 'VIDEO'
                  ? 'bg-[#C2E7FF]/80 dark:bg-[#004A77] text-[#001D35] dark:text-[#C2E7FF] font-bold'
                  : 'text-[#444746] dark:text-[#C4C7C5] hover:bg-black/5 dark:hover:bg-white/10 font-medium'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Film size={16} className="shrink-0 text-[#D93025] dark:text-[#F28B82]" />
                <span className="truncate">Video</span>
              </span>
              <span className="text-[11px] font-mono opacity-75">{event.videosCount || 0}</span>
            </button>

            <button
              type="button"
              onClick={() => {
                setMediaTypeFilter('ALL');
                if (activeTab !== 'all') {
                  setFavoritesOnly(true);
                  switchMainTab('all', { folder: '' });
                } else {
                  setFavoritesOnly((v) => !v);
                }
              }}
              className={`w-full px-3.5 py-2 rounded-full flex items-center justify-between gap-2 transition-colors cursor-pointer ${
                activeTab === 'all' && favoritesOnly
                  ? 'bg-[#FBE7EB] dark:bg-[#84254F]/35 text-[#84254F] dark:text-[#F8BBD0] font-bold'
                  : 'text-[#444746] dark:text-[#C4C7C5] hover:bg-black/5 dark:hover:bg-white/10 font-medium'
              }`}
            >
              <span className="flex items-center gap-2.5 min-w-0">
                <Heart size={16} className={`shrink-0 ${favoritesOnly ? 'fill-rose-500 text-rose-500' : ''}`} />
                <span className="truncate">{language === 'id' ? 'Favorit Saya' : 'Starred'}</span>
              </span>
              <span className="text-[11px] font-mono opacity-75">
                {allMedia.filter((m) => m.isFavorited).length}
              </span>
            </button>
          </nav>

          {/* Bottom Sidebar Event Info & Utility Card (mirrors Drive Storage card) */}
          <div className="mt-2 pt-3 border-t border-[#2B2B2B]/10 dark:border-white/10 space-y-2.5 px-1">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-[#84254F] dark:text-[#F7C65B]">
                {language === 'id' ? 'Dokumentasi Acara' : 'Event Archive'}
              </p>
              <h1 className="font-display text-base font-extrabold text-[#1E2D4D] dark:text-[#E3E3E3] leading-snug mt-0.5">
                {event.title}
              </h1>
              {event.organizer && (
                <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] mt-0.5">
                  {language === 'id' ? 'Penyelenggara:' : 'Host:'} {event.organizer.name}
                </p>
              )}
              <div className="mt-2 h-1.5 w-full rounded-full bg-[#2B2B2B]/10 dark:bg-white/10 overflow-hidden">
                <div className="h-full bg-[#174C48] dark:bg-[#8BEBD3] rounded-full w-full" />
              </div>
              <p className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] mt-1 font-medium">
                {event.photosCount || 0} {language === 'id' ? 'Foto' : 'Photos'} · {event.videosCount || 0} Video
              </p>
            </div>

            <div className="space-y-1.5">
              <button
                type="button"
                onClick={handleCopyLink}
                className="w-full px-3 py-1.5 rounded-full border border-[#2B2B2B]/15 dark:border-white/15 bg-white/80 dark:bg-[#282A2E] hover:bg-white dark:hover:bg-[#33363C] text-xs font-semibold text-[#1E2D4D] dark:text-[#E3E3E3] flex items-center justify-center gap-1.5 transition-colors cursor-pointer"
              >
                {copied ? <Check size={13} className="text-emerald-600 dark:text-emerald-400" /> : <Share2 size={13} className="text-[#425D9A] dark:text-[#8AB4F8]" />}
                <span>{copied ? t("Link copied!") : (language === 'id' ? 'Bagikan Link Acara' : 'Share Event')}</span>
              </button>

              <Link
                href="/c"
                className="w-full px-3 py-1.5 rounded-full border border-[#2B2B2B]/15 dark:border-white/15 bg-white/60 dark:bg-[#282A2E] hover:bg-white dark:hover:bg-[#33363C] text-xs font-semibold text-[#84254F] dark:text-[#F48FB1] flex items-center justify-center gap-1.5 transition-colors"
              >
                <Camera size={13} />
                <span>{language === 'id' ? 'Klaim Struk QR Booth' : 'Claim Booth QR'}</span>
              </Link>

              {(user?.role === 'ORGANIZER' || user?.role === 'ADMIN') && (
                <Link
                  href={`/organizer?event=${event.slug}`}
                  className="w-full px-3 py-1.5 rounded-full bg-[#174C48] hover:bg-[#113936] text-white text-xs font-semibold flex items-center justify-center gap-1.5 transition-colors"
                >
                  <UploadCloud size={13} />
                  <span>{language === 'id' ? 'Kelola & Unggah' : 'Manage & Upload'}</span>
                </Link>
              )}
            </div>
          </div>
        </aside>

        {/* RIGHT FULL-WIDTH DRIVE WORKSPACE COLUMN */}
        <div className="flex-1 min-w-0 w-full flex flex-col gap-2.5">
          {/* Compact Event Header Card (Mobile & Tablet < lg only — Desktop uses the clean Google Drive Sidebar!) */}
          <section className="lg:hidden bg-white dark:bg-[#1E1F22] rounded-2xl border border-[#2B2B2B]/10 dark:border-white/10 shadow-sm overflow-hidden">
            <div className="pp-palette-bar" aria-hidden="true" />
            <div className="p-3.5 space-y-2.5">
              <div className="flex items-start justify-between gap-2">
                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-1.5 mb-1">
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#425D9A]/10 dark:bg-[#8AB4F8]/15 text-[#425D9A] dark:text-[#8AB4F8] rounded-full text-[10px] font-bold uppercase tracking-wider">
                      <span className="w-1.5 h-1.5 rounded-full bg-[#D12730] dark:bg-[#F28B82]" aria-hidden="true" />
                      <span>{language === 'id' ? 'Dokumentasi' : 'Archive'}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 px-2 py-0.5 bg-[#FAF7F0] dark:bg-[#282A2E] border border-[#2B2B2B]/10 dark:border-white/10 rounded-full text-[10px] font-semibold text-[#1E2D4D] dark:text-[#E3E3E3]">
                      <span>{event.photosCount || 0} {language === 'id' ? 'Foto' : 'Photos'}</span>
                      <span>·</span>
                      <span>{event.videosCount || 0} Video</span>
                    </span>
                  </div>
                  <h2 className="font-display text-lg font-extrabold leading-tight text-[#1E2D4D] dark:text-[#E3E3E3] truncate">
                    {event.title}
                  </h2>
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-[11px] text-[#5C6573] dark:text-[#9AA0A6] mt-0.5">
                    <span className="inline-flex items-center gap-1">
                      <Calendar size={11} className="text-[#D12730] dark:text-[#F28B82]" />
                      <span>{formatDate(event.date)}</span>
                    </span>
                    {event.location && (
                      <span className="inline-flex items-center gap-1">
                        <MapPin size={11} className="text-[#425D9A] dark:text-[#8AB4F8]" />
                        <span>{event.location}</span>
                      </span>
                    )}
                  </div>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-1.5">
                <button
                  type="button"
                  onClick={handleOpenBooth}
                  className="flex-1 min-w-0 inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl bg-[#84254F] hover:bg-[#6E1D41] text-white text-xs font-bold shadow-sm cursor-pointer"
                >
                  <Sparkles size={14} className="shrink-0" />
                  <span className="truncate">{language === 'id' ? 'Cari Wajah Saya' : 'Find My Photos'}</span>
                </button>
                <button
                  type="button"
                  onClick={handleCopyLink}
                  className="inline-flex items-center justify-center gap-1 px-3 py-2 rounded-xl border border-[#2B2B2B]/15 dark:border-white/15 bg-white dark:bg-[#282A2E] text-[#2B2B2B] dark:text-[#E3E3E3] text-xs font-semibold cursor-pointer shrink-0"
                  title={language === 'id' ? 'Bagikan link acara' : 'Share event link'}
                >
                  {copied ? <Check size={14} className="text-emerald-600 dark:text-emerald-400" /> : <Share2 size={14} className="text-[#425D9A] dark:text-[#8AB4F8]" />}
                </button>
                <Link
                  href="/c"
                  className="inline-flex items-center justify-center gap-1 px-2.5 py-2 rounded-xl border border-[#2B2B2B]/15 dark:border-white/15 bg-[#FAF7F0] dark:bg-[#282A2E] text-[#84254F] dark:text-[#F48FB1] text-xs font-bold shrink-0"
                >
                  <Camera size={13} />
                  <span>QR</span>
                </Link>
                {(user?.role === 'ORGANIZER' || user?.role === 'ADMIN') && (
                  <Link
                    href={`/organizer?event=${event.slug}`}
                    className="inline-flex items-center justify-center p-2 rounded-xl bg-[#174C48] text-white shrink-0"
                    title={language === 'id' ? 'Kelola & Unggah' : 'Manage'}
                  >
                    <UploadCloud size={14} />
                  </Link>
                )}
              </div>
            </div>
          </section>

          {/* Top Google Drive Search Bar Row (sits cleanly above the white rounded file canvas — just like Google Drive!) */}
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            {/* Mobile/Tablet Mode Pill Switcher */}
            <div className="lg:hidden flex items-center gap-1 p-1 bg-white/90 dark:bg-[#1E1F22] rounded-full border border-[#2B2B2B]/10 dark:border-white/10 w-full max-w-full sm:w-auto shrink-0 overflow-hidden">
              <button
                type="button"
                onClick={() => {
                  setFavoritesOnly(false);
                  switchMainTab('all', { folder: currentFolder });
                }}
                className={`flex-1 min-w-0 px-2 py-1.5 rounded-full text-[11px] font-bold transition-all flex items-center justify-center gap-1 cursor-pointer ${
                  activeTab === 'all' ? 'bg-[#174C48] dark:bg-[#004A77] text-white dark:text-[#C2E7FF]' : 'text-[#5F6368] dark:text-[#9AA0A6]'
                }`}
              >
                <HardDrive size={12} className="shrink-0" />
                <span className="truncate">Drive ({event.mediaCount || 0})</span>
              </button>
              <button
                type="button"
                onClick={() => switchMainTab('photobooth')}
                className={`flex-1 min-w-0 px-2 py-1.5 rounded-full text-[11px] font-bold transition-all flex items-center justify-center gap-1 cursor-pointer ${
                  activeTab === 'photobooth' ? 'bg-[#84254F] text-white' : 'text-[#5F6368] dark:text-[#9AA0A6]'
                }`}
              >
                <Camera size={12} className="shrink-0" />
                <span className="truncate">Booth ({photoboothCount ?? event.photoboothCount ?? 0})</span>
              </button>
              <button
                type="button"
                onClick={() => switchMainTab('personal')}
                className={`flex-1 min-w-0 px-2 py-1.5 rounded-full text-[11px] font-bold transition-all flex items-center justify-center gap-1 cursor-pointer ${
                  activeTab === 'personal' ? 'bg-[#425D9A] text-white' : 'text-[#5F6368] dark:text-[#9AA0A6]'
                }`}
              >
                <Sparkles size={12} className="shrink-0" />
                <span className="truncate">{language === 'id' ? `Wajah (${personalMedia.length})` : `Face (${personalMedia.length})`}</span>
              </button>
            </div>

            {/* Wide Google Drive Pill Search Bar */}
            {activeTab === 'all' && (
              <div className="relative flex-1 max-w-2xl">
                <Search size={16} className="absolute left-4 top-1/2 -translate-y-1/2 text-[#5F6368] dark:text-[#9AA0A6] pointer-events-none" />
                <input
                  ref={searchInputRef}
                  id="event-drive-search"
                  name="eventDriveSearch"
                  type="text"
                  value={searchInput}
                  onChange={(e) => setSearchInput(e.target.value)}
                  placeholder={language === 'id' ? 'Telusuri di Drive acara… (/)' : 'Search in Event Drive… (/)'}
                  className="w-full pl-10 pr-9 py-2.5 rounded-full bg-white dark:bg-[#282A2E] hover:bg-[#FCFBF7] dark:hover:bg-[#33363C] focus:bg-white dark:focus:bg-[#1E1F22] border border-[#2B2B2B]/15 dark:border-white/10 focus:border-[#174C48]/50 dark:focus:border-[#8AB4F8]/60 shadow-sm text-[13px] font-medium text-[#1F1F1F] dark:text-[#E3E3E3] placeholder:text-[#5F6368] dark:placeholder:text-[#9AA0A6] focus:outline-none transition-all"
                />
                {searchInput && (
                  <button
                    type="button"
                    aria-label="Hapus pencarian"
                    onClick={() => setSearchInput('')}
                    className="absolute right-3 top-1/2 -translate-y-1/2 w-6 h-6 rounded-full hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-white cursor-pointer"
                  >
                    <X size={14} />
                  </button>
                )}
              </div>
            )}
          </div>

          {/* FULL-WIDTH ROUNDED GOOGLE DRIVE CANVAS */}
          <section className="bg-white dark:bg-[#1E1F22] rounded-[20px] border border-[#2B2B2B]/10 dark:border-white/10 shadow-[0_8px_28px_-18px_rgba(24,34,52,0.14)] dark:shadow-[0_12px_32px_-16px_rgba(0,0,0,0.65)] flex-1 flex flex-col min-h-[calc(100vh-175px)] max-w-full overflow-x-clip">
            {/* Drive Canvas Header (Matches Google Drive screenshot: Path + Layout Switcher on Row 1, AI CTA + Filter Chips on Row 2) */}
            <div className="md:sticky md:top-[72px] md:z-20 bg-white/95 dark:bg-[#1E1F22]/95 backdrop-blur-md rounded-t-[20px] border-b border-[#2B2B2B]/10 dark:border-white/10 px-3 sm:px-5 pt-3.5 pb-3 space-y-2.5">
              {/* Row 1: Big Google Drive Path Heading + List/Grid Pill Toggle + Info Icon */}
              <div className="flex items-center justify-between gap-2">
                {activeTab === 'all' ? (
                  <nav aria-label="Folder path" className="flex items-center gap-0.5 overflow-x-auto min-w-0">
                    <a
                      href={buildEventUrl({ folder: null, file: null, tab: 'all' })}
                      onClick={(e) => {
                        if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                          e.preventDefault();
                          setFavoritesOnly(false);
                          navigateToFolder('');
                        }
                      }}
                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full text-[15px] sm:text-[19px] transition-colors whitespace-nowrap ${
                        !currentFolder && !favoritesOnly
                          ? 'font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]'
                          : 'font-medium text-[#5F6368] dark:text-[#9AA0A6] hover:bg-[#F1F3F4] dark:hover:bg-white/10 hover:text-[#1F1F1F] dark:hover:text-white'
                      }`}
                    >
                      <span>{language === 'id' ? 'Drive Acara' : 'Event Drive'}</span>
                    </a>
                    {favoritesOnly && (
                      <span className="inline-flex items-center gap-1 shrink-0">
                        <ChevronRight size={17} className="text-[#5F6368]/65 dark:text-[#9AA0A6]/65" />
                        <span className="px-2 py-0.5 rounded-full text-[15px] sm:text-[19px] font-semibold text-[#84254F] dark:text-[#F48FB1]">
                          {language === 'id' ? 'Favorit Saya' : 'Starred'}
                        </span>
                      </span>
                    )}
                    {folderBreadcrumbs.map((crumb, idx) => {
                      const isLast = idx === folderBreadcrumbs.length - 1;
                      return (
                        <span key={crumb.path} className="inline-flex items-center gap-0.5 shrink-0">
                          <ChevronRight size={17} className="text-[#5F6368]/65 dark:text-[#9AA0A6]/65" />
                          <a
                            href={buildEventUrl({ folder: crumb.path, file: null, tab: 'all' })}
                            onClick={(e) => {
                              if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                                e.preventDefault();
                                navigateToFolder(crumb.path);
                              }
                            }}
                            className={`px-2.5 py-1 rounded-full text-[15px] sm:text-[19px] transition-colors whitespace-nowrap ${
                              isLast
                                ? 'font-semibold text-[#1F1F1F] dark:text-[#E3E3E3]'
                                : 'font-medium text-[#5F6368] dark:text-[#9AA0A6] hover:bg-[#F1F3F4] dark:hover:bg-white/10 hover:text-[#1F1F1F] dark:hover:text-white'
                            }`}
                          >
                            {crumb.name}
                          </a>
                        </span>
                      );
                    })}
                  </nav>
                ) : activeTab === 'photobooth' ? (
                  <div className="flex flex-wrap items-center gap-2">
                    <h2 className="text-[16px] sm:text-[19px] font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] flex items-center gap-2">
                      <Camera size={18} className="text-[#84254F] dark:text-[#F48FB1]" />
                      <span>{language === 'id' ? 'Galeri Photobooth' : 'Photobooth Gallery'}</span>
                    </h2>
                    <span className="px-2.5 py-0.5 rounded-full bg-[#FBE7EB] dark:bg-[#84254F]/35 text-[#84254F] dark:text-[#F8BBD0] text-[11px] font-bold">
                      {photoboothCount ?? event.photoboothCount ?? 0} {language === 'id' ? 'Sesi Publik' : 'Public Sessions'}
                    </span>
                  </div>
                ) : (
                  <h2 className="text-[16px] sm:text-[19px] font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] flex items-center gap-2">
                    <Sparkles size={18} className="text-[#84254F] dark:text-[#F48FB1]" />
                    <span>{language === 'id' ? 'Foto Wajah Saya' : 'My Matched Photos'}</span>
                  </h2>
                )}

                {/* Right: Google Drive List/Grid Pill Toggle + Info Icon */}
                {activeTab === 'all' && (
                  <div className="flex items-center gap-1.5 shrink-0">
                    <div
                      className="inline-flex items-center rounded-full border border-[#2B2B2B]/20 dark:border-white/20 overflow-hidden bg-white dark:bg-[#282A2E]"
                      role="group"
                      aria-label={language === 'id' ? 'Tampilan tata letak' : 'Layout view'}
                    >
                      <button
                        type="button"
                        onClick={() => handleSetViewMode('list')}
                        title={language === 'id' ? 'Tata letak daftar (V)' : 'List layout (V)'}
                        className={`px-2.5 sm:px-3 py-1.5 inline-flex items-center gap-1 text-xs transition-colors cursor-pointer border-r border-[#2B2B2B]/15 dark:border-white/15 ${
                          viewMode === 'list'
                            ? 'bg-[#C2E7FF]/80 dark:bg-[#004A77] text-[#001D35] dark:text-[#C2E7FF] font-semibold'
                            : 'text-[#444746] dark:text-[#C4C7C5] hover:bg-[#F1F3F4] dark:hover:bg-white/10'
                        }`}
                      >
                        {viewMode === 'list' && <Check size={12} className="hidden sm:inline" />}
                        <List size={15} />
                      </button>
                      <button
                        type="button"
                        onClick={() => handleSetViewMode('grid')}
                        title={language === 'id' ? 'Tata letak petak (V)' : 'Grid layout (V)'}
                        className={`px-2.5 sm:px-3 py-1.5 inline-flex items-center gap-1 text-xs transition-colors cursor-pointer ${
                          viewMode === 'grid'
                            ? 'bg-[#C2E7FF]/80 dark:bg-[#004A77] text-[#001D35] dark:text-[#C2E7FF] font-semibold'
                            : 'text-[#444746] dark:text-[#C4C7C5] hover:bg-[#F1F3F4] dark:hover:bg-white/10'
                        }`}
                      >
                        {viewMode === 'grid' && <Check size={12} className="hidden sm:inline" />}
                        <LayoutGrid size={15} />
                      </button>
                    </div>

                    <button
                      type="button"
                      onClick={() => {
                        if (selectedMediaItems.length === 1) {
                          openMediaViewerWithInfo(selectedMediaItems[0]);
                        } else if (displayedAllMedia[0]) {
                          openMediaViewerWithInfo(displayedAllMedia[0]);
                        }
                      }}
                      title={language === 'id' ? 'Lihat detail file (I)' : 'View file details (I)'}
                      aria-label={language === 'id' ? 'Detail file' : 'File details'}
                      className="hidden sm:flex w-9 h-9 rounded-full hover:bg-[#F1F3F4] dark:hover:bg-white/10 text-[#444746] dark:text-[#C4C7C5] items-center justify-center transition-colors cursor-pointer"
                    >
                      <Info size={17} />
                    </button>
                  </div>
                )}
              </div>

              {/* Row 2: Google Drive Filter Chips Row (AI Face Search CTA + Type Chips + Sort + Select All) */}
              {activeTab === 'all' ? (
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {/* Accent AI Face CTA Chip (mirrors Google Drive's blue "Ask Gemini" chip!) */}
                    <button
                      type="button"
                      onClick={handleOpenBooth}
                      className="hidden sm:inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#84254F] hover:bg-[#6E1D41] text-white text-xs font-bold shadow-sm transition-colors cursor-pointer"
                    >
                      <Sparkles size={13} />
                      <span>{language === 'id' ? 'Cari Wajah AI' : 'AI Face Search'}</span>
                    </button>
                    <span className="hidden sm:inline-block h-5 w-px bg-[#2B2B2B]/15 dark:bg-white/15 mx-0.5" aria-hidden="true" />

                    {(['ALL', 'PHOTO', 'VIDEO'] as const).map((mediaType) => {
                      const active = !favoritesOnly && mediaTypeFilter === mediaType;
                      return (
                        <button
                          type="button"
                          key={mediaType}
                          onClick={() => {
                            setFavoritesOnly(false);
                            setMediaTypeFilter(mediaType);
                          }}
                          className={`inline-flex items-center gap-1 px-2.5 sm:px-3 py-1 rounded-lg text-[11.5px] sm:text-xs font-semibold border transition-colors cursor-pointer ${
                            active
                              ? 'bg-[#C2E7FF]/75 dark:bg-[#004A77] border-[#7FCFFF] dark:border-[#7FCFFF]/40 text-[#001D35] dark:text-[#C2E7FF]'
                              : 'bg-white dark:bg-[#282A2E] border-[#2B2B2B]/15 dark:border-white/15 text-[#444746] dark:text-[#C4C7C5] hover:bg-[#F1F3F4] dark:hover:bg-[#33363C]'
                          }`}
                        >
                          {active && <Check size={12} className="shrink-0" />}
                          <span>
                            {mediaType === 'ALL'
                              ? language === 'id'
                                ? 'Semua'
                                : 'All'
                              : mediaType === 'PHOTO'
                              ? language === 'id'
                                ? 'Foto'
                                : 'Photos'
                              : 'Video'}
                          </span>
                        </button>
                      );
                    })}

                    <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg border border-[#2B2B2B]/15 dark:border-white/15 bg-white dark:bg-[#282A2E] hover:bg-[#F1F3F4] dark:hover:bg-[#33363C] text-[11.5px] sm:text-xs transition-colors">
                      <ArrowUpDown size={12.5} className="text-[#5F6368] dark:text-[#9AA0A6]" />
                      <select
                        id="event-drive-sort"
                        name="eventDriveSort"
                        aria-label={language === 'id' ? 'Urutkan' : 'Sort by'}
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as any)}
                        className="bg-transparent text-[11.5px] sm:text-xs font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] focus:outline-none cursor-pointer"
                      >
                        <option value="newest" className="dark:bg-[#1E1F22] dark:text-[#E3E3E3]">{language === 'id' ? 'Terbaru' : 'Newest'}</option>
                        <option value="name_asc" className="dark:bg-[#1E1F22] dark:text-[#E3E3E3]">{language === 'id' ? 'Nama A–Z' : 'Name A–Z'}</option>
                        <option value="name_desc" className="dark:bg-[#1E1F22] dark:text-[#E3E3E3]">{language === 'id' ? 'Nama Z–A' : 'Name Z–A'}</option>
                        <option value="size_desc" className="dark:bg-[#1E1F22] dark:text-[#E3E3E3]">{language === 'id' ? 'Ukuran Terbesar' : 'Largest first'}</option>
                        <option value="oldest" className="dark:bg-[#1E1F22] dark:text-[#E3E3E3]">{language === 'id' ? 'Terlama' : 'Oldest'}</option>
                      </select>
                    </div>
                  </div>

                  {displayedAllMedia.length > 0 && (
                    <button
                      type="button"
                      onClick={selectAllVisible}
                      className="px-2.5 sm:px-3 py-1 rounded-lg border border-[#2B2B2B]/15 dark:border-white/15 bg-white dark:bg-[#282A2E] hover:bg-[#F1F3F4] dark:hover:bg-[#33363C] text-[11.5px] sm:text-xs font-semibold text-[#444746] dark:text-[#C4C7C5] transition-colors inline-flex items-center gap-1.5 cursor-pointer shrink-0"
                    >
                      <CheckSquare size={13} className="text-[#425D9A] dark:text-[#8AB4F8]" />
                      <span>
                        {displayedAllMedia.every((m) => selectedIds.includes(m.id))
                          ? language === 'id'
                            ? 'Batal'
                            : 'Clear'
                          : language === 'id'
                          ? 'Pilih semua'
                          : 'Select all'}
                      </span>
                    </button>
                  )}
                </div>
              ) : activeTab === 'personal' && user?.hasScannedFace ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                    <span className="inline-flex items-center gap-1.5 text-[#5F6368] dark:text-[#9AA0A6] font-medium">
                      <SlidersHorizontal size={13} />
                      <span>{t("Matching sensitivity:")}</span>
                    </span>
                    <div className="inline-flex bg-[#F1F3F4] dark:bg-[#282A2E] rounded-lg p-0.5">
                      {[
                        { label: language === 'id' ? 'Tinggi' : 'Strict', val: 0.35 },
                        { label: t("Balanced"), val: 0.5 },
                        { label: t("Broader"), val: 0.65 },
                      ].map((item) => (
                        <button
                          type="button"
                          key={item.label}
                          onClick={() => setSensitivity(item.val)}
                          className={`px-3 py-1 text-xs font-semibold rounded-md transition-colors cursor-pointer ${
                            sensitivity === item.val
                              ? 'bg-white dark:bg-[#004A77] text-[#1E2D4D] dark:text-[#C2E7FF] shadow-sm'
                              : 'text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-white'
                          }`}
                        >
                          {item.label}
                        </button>
                      ))}
                    </div>
                  </div>
                ) : null}

            {/* Google Drive Signature Selection Action Bar (appears when 1+ items selected) */}
            {selectedIds.length > 0 && (
              <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 sm:px-3.5 py-1.5 rounded-full bg-[#E8F0FE] dark:bg-[#004A77]/80 border border-[#1A73E8]/25 dark:border-[#7FCFFF]/30 text-[#1F1F1F] dark:text-[#E3E3E3] text-xs">
                <div className="flex items-center gap-1.5 sm:gap-2 min-w-0">
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedIds([]);
                      setFocusedMediaId(null);
                    }}
                    aria-label={t("Clear selection")}
                    title={`${t("Clear selection")} (Esc)`}
                    className="w-7 h-7 rounded-full hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center text-[#444746] dark:text-[#E3E3E3] cursor-pointer shrink-0"
                  >
                    <X size={15} />
                  </button>
                  <span className="font-bold text-[#001D35] dark:text-[#C2E7FF] whitespace-nowrap">
                    {selectedIds.length} {language === 'id' ? 'dipilih' : 'selected'}
                  </span>
                  {selectedIds.length === 1 && (
                    <span className="hidden lg:inline text-[11px] text-[#444746]/80 dark:text-[#C2E7FF]/80 truncate">
                      · {language === 'id' ? 'Klik 2× / Enter untuk pratinjau' : 'Double-click / Enter to preview'}
                    </span>
                  )}
                </div>

                <div className="flex items-center gap-0.5 sm:gap-1 shrink-0">
                  {selectedMediaItems.length === 1 && (
                    <button
                      type="button"
                      onClick={() => openMediaViewer(selectedMediaItems[0])}
                      title={language === 'id' ? 'Pratinjau (Enter)' : 'Preview (Enter)'}
                      className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-white dark:bg-[#1E1F22] hover:bg-[#F8FAFD] dark:hover:bg-[#282A2E] text-[#0B57D0] dark:text-[#8AB4F8] font-semibold shadow-sm transition-colors cursor-pointer"
                    >
                      <Eye size={13.5} />
                      <span className="hidden sm:inline">{language === 'id' ? 'Pratinjau' : 'Preview'}</span>
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={() => handleDownloadSelectedItems()}
                    title={
                      selectedIds.length === 1
                        ? language === 'id'
                          ? 'Unduh HD'
                          : 'Download HD'
                        : language === 'id'
                        ? 'Unduh ZIP'
                        : 'Download ZIP'
                    }
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-[#1F1F1F] dark:text-[#E3E3E3] font-semibold transition-colors cursor-pointer"
                  >
                    {selectedIds.length === 1 ? <Download size={14} /> : <Archive size={14} />}
                    <span className="hidden sm:inline">
                      {selectedIds.length === 1
                        ? language === 'id'
                          ? 'Unduh HD'
                          : 'Download'
                        : 'ZIP'}
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => void handleCopySelectedLinks()}
                    title={language === 'id' ? 'Salin link file (Ctrl+C)' : 'Copy file link (Ctrl+C)'}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-[#1F1F1F] dark:text-[#E3E3E3] font-semibold transition-colors cursor-pointer"
                  >
                    <Link2 size={14} />
                    <span className="hidden md:inline">{language === 'id' ? 'Salin Link' : 'Copy Link'}</span>
                  </button>

                  <button
                    type="button"
                    onClick={handleFavoriteAllSelected}
                    title={t("Add selected to favorites")}
                    className="w-7 h-7 sm:w-8 sm:h-8 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-[#444746] dark:text-[#E3E3E3] hover:text-rose-600 dark:hover:text-rose-400 flex items-center justify-center transition-colors cursor-pointer"
                  >
                    <Heart size={14} />
                  </button>

                  {selectedMediaItems.length === 1 && (
                    <button
                      type="button"
                      onClick={() => openMediaViewerWithInfo(selectedMediaItems[0])}
                      title={language === 'id' ? 'Detail File (I)' : 'File Details (I)'}
                      className="w-7 h-7 sm:w-8 sm:h-8 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-[#444746] dark:text-[#E3E3E3] hover:text-[#0B57D0] dark:hover:text-[#8AB4F8] flex items-center justify-center transition-colors cursor-pointer"
                    >
                      <Info size={14} />
                    </button>
                  )}

                  <button
                    type="button"
                    onClick={selectAllVisible}
                    title={language === 'id' ? 'Pilih semua (Ctrl+A)' : 'Select all (Ctrl+A)'}
                    className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-[#0B57D0] dark:text-[#C2E7FF] font-semibold transition-colors cursor-pointer"
                  >
                    <CheckCheck size={14} />
                    <span className="hidden sm:inline">
                      {activeLightboxList.length > 0 && activeLightboxList.every((m) => selectedIds.includes(m.id))
                        ? language === 'id'
                          ? 'Batal'
                          : 'None'
                        : 'Ctrl+A'}
                    </span>
                  </button>
                </div>
              </div>
            )}
          </div>

          <div className="p-3 sm:p-5">

        {/* TAB 0: DEDICATED PHOTOBOOTH GALLERY TAB (QR-Claim-Style Interactive Studio) */}
        {activeTab === 'photobooth' && (
          <PublicPhotoboothGallery
            event={event}
            accessKey={accessKey}
            selectedBoothKey={selectedBoothKey}
            onSelectBoothKey={handleSelectBoothSession}
            userRole={user?.role}
            onCountChange={(cnt) => setPhotoboothCount(cnt)}
          />
        )}

        {/* TAB 1: PERSONAL MEDIA (SEARCH BY FACE) */}
        {activeTab === 'personal' && (
          <div>
            {!user ? (
              <div className="bg-white dark:bg-[#282A2E] rounded-3xl border border-[#2B2B2B]/10 dark:border-white/10 p-8 sm:p-10 text-center max-w-2xl mx-auto shadow-[0_14px_34px_-20px_rgba(24,34,52,0.12)]">
                <div className="w-14 h-14 rounded-2xl bg-[#425D9A]/10 dark:bg-[#8AB4F8]/15 text-[#425D9A] dark:text-[#8AB4F8] flex items-center justify-center mx-auto mb-5">
                  <Lock size={24} />
                </div>
                <h2 className="font-display text-2xl font-extrabold mb-2 text-[#1E2D4D] dark:text-[#E3E3E3]">
                  {t("Find your moments at this event")}
                </h2>
                <p className="text-sm text-[#5C6573] dark:text-[#9AA0A6] leading-relaxed mb-7 max-w-md mx-auto">
                  {t("Sign in to connect your face and find the photos and videos you appear in at this event.")}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-7 text-left">
                  {[
                    language === 'id' ? 'Masuk 1 klik pakai Google atau akun PowerPlay' : 'Sign in in 1 click with Google or PowerPlay account',
                    language === 'id' ? 'Lengkapi nama & WA lalu ambil 1 selfie panduan' : 'Fill name & phone, then take 1 quick guide selfie',
                    language === 'id' ? 'Foto Anda langsung terkumpul otomatis' : 'Your matched photos appear instantly',
                  ].map((stepText, idx) => (
                    <div key={idx} className="p-3.5 rounded-2xl bg-[#FAF7F0] dark:bg-[#1E1F22] border border-[#2B2B2B]/10 dark:border-white/10 flex items-start gap-2.5">
                      <span className="w-6 h-6 rounded-full bg-[#425D9A] text-white flex items-center justify-center text-xs font-bold shrink-0">
                        {idx + 1}
                      </span>
                      <span className="text-xs font-medium text-[#2B2B2B] dark:text-[#E3E3E3] leading-snug">{stepText}</span>
                    </div>
                  ))}
                </div>

                <button
                  onClick={() => setShowAuthModal(true)}
                  className="px-7 py-3 bg-[#425D9A] hover:bg-[#354C82] text-white rounded-xl text-sm font-semibold transition-colors shadow-sm cursor-pointer"
                >
                  {language === 'id' ? 'Masuk dengan Google / Akun' : 'Sign in with Google / Account'}
                </button>
              </div>
            ) : personalLoading ? (
              <StudioLoader variant="section" compact label={t("Finding your moments…")} />
            ) : personalStatus?.code === 'PROFILE_REQUIRED' && personalMedia.length === 0 ? (
              <div className="bg-white dark:bg-[#282A2E] rounded-3xl border border-[#2B2B2B]/10 dark:border-white/10 p-8 sm:p-10 text-center max-w-xl mx-auto shadow-[0_14px_34px_-20px_rgba(24,34,52,0.12)]">
                <div className="w-14 h-14 rounded-2xl bg-[#FFD100]/25 dark:bg-[#FFD100]/15 text-[#1E2D4D] dark:text-[#F7C65B] flex items-center justify-center mx-auto mb-5">
                  <ShieldCheck size={26} />
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-extrabold mb-2 text-[#1E2D4D] dark:text-[#E3E3E3]">
                  {language === 'id' ? 'Lengkapi Data Diri Sebelum Mencari' : 'Profile Details Required'}
                </h2>
                <p className="text-sm text-[#5C6573] dark:text-[#9AA0A6] leading-relaxed mb-7 max-w-md mx-auto">
                  {language === 'id'
                    ? 'Untuk melindungi privasi dan ketertiban acara, lengkapi nama dan nomor WhatsApp Anda sebelum menjalankan pencarian wajah.'
                    : 'To protect privacy, please complete your name and WhatsApp number before searching faces.'}
                </p>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
                  <button
                    onClick={handleOpenBooth}
                    className="w-full sm:w-auto px-6 py-3 bg-[#425D9A] hover:bg-[#354C82] text-white rounded-xl text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 cursor-pointer shadow-sm"
                  >
                    <Camera size={16} />
                    <span>{language === 'id' ? 'Lengkapi Data & Pindai Ulang' : 'Complete Details & Scan'}</span>
                  </button>
                  <button
                    onClick={() => setActiveTab('all')}
                    className="w-full sm:w-auto px-5 py-3 bg-white dark:bg-[#1E1F22] border border-[#2B2B2B]/15 dark:border-white/15 hover:bg-[#FAF7F0] dark:hover:bg-[#33363C] text-[#2B2B2B] dark:text-[#E3E3E3] rounded-xl text-sm font-semibold transition-colors cursor-pointer"
                  >
                    {language === 'id' ? 'Lihat Semua Foto Acara' : 'Browse All Photos'}
                  </button>
                </div>
              </div>
            ) : personalStatus?.consentRevoked && personalMedia.length === 0 ? (
              <div className="bg-white dark:bg-[#282A2E] rounded-3xl border border-[#2B2B2B]/10 dark:border-white/10 p-8 sm:p-10 text-center max-w-xl mx-auto shadow-[0_14px_34px_-20px_rgba(24,34,52,0.12)]">
                <div className="w-14 h-14 rounded-2xl bg-red-50 dark:bg-red-500/15 text-[#D12730] dark:text-[#F28B82] flex items-center justify-center mx-auto mb-5">
                  <Lock size={26} />
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-extrabold mb-2 text-[#1E2D4D] dark:text-[#E3E3E3]">
                  {language === 'id' ? 'Persetujuan Pencarian Wajah Dicabut' : 'Face Matching Consent Withdrawn'}
                </h2>
                <p className="text-sm text-[#5C6573] dark:text-[#9AA0A6] leading-relaxed mb-7 max-w-md mx-auto">
                  {language === 'id'
                    ? 'Anda telah mencabut persetujuan pencarian wajah di Pusat Privasi. Aktifkan kembali kapan saja jika ingin mencari foto Anda.'
                    : 'You have withdrawn face search consent in the Privacy Centre. Re-enable it anytime to search your photos.'}
                </p>
                <Link
                  href="/privacy"
                  className="px-6 py-3 bg-[#425D9A] hover:bg-[#354C82] text-white rounded-xl text-sm font-semibold transition-colors inline-flex items-center gap-2"
                >
                  <span>{language === 'id' ? 'Buka Pusat Privasi' : 'Open Privacy Centre'}</span>
                </Link>
              </div>
            ) : (!user.hasScannedFace || personalStatus?.locked) && personalMedia.length === 0 ? (
              <div className="bg-white dark:bg-[#282A2E] rounded-3xl border border-[#2B2B2B]/10 dark:border-white/10 p-8 sm:p-10 text-center max-w-xl mx-auto shadow-[0_14px_34px_-20px_rgba(24,34,52,0.12)]">
                <div className="w-14 h-14 rounded-2xl bg-[#FFD100]/25 dark:bg-[#FFD100]/15 text-[#1E2D4D] dark:text-[#F7C65B] flex items-center justify-center mx-auto mb-5">
                  <Camera size={26} />
                </div>
                <h2 className="font-display text-2xl font-extrabold mb-2 text-[#1E2D4D] dark:text-[#E3E3E3]">
                  {t("Find your photos with a selfie")}
                </h2>
                <p className="text-sm text-[#5C6573] dark:text-[#9AA0A6] leading-relaxed mb-7">
                  {language === 'id' ? (
                    <>
                      Halo <strong className="text-[#1E2D4D] dark:text-[#E3E3E3]">{user.name}</strong>, ambil foto selfie singkat atau unggah foto wajahmu untuk menemukan momen kamu di{' '}
                      <em className="not-italic font-semibold text-[#1E2D4D] dark:text-[#E3E3E3]">{event.title}</em>. Anda juga bisa menandai foto Anda langsung dari tab Drive Acara.
                    </>
                  ) : (
                    <>
                      Hello <strong className="text-[#1E2D4D] dark:text-[#E3E3E3]">{user.name}</strong>, capture a quick selfie or upload a face photo to find your moments at{' '}
                      <em className="not-italic font-semibold text-[#1E2D4D] dark:text-[#E3E3E3]">{event.title}</em>.
                    </>
                  )}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    onClick={handleOpenBooth}
                    className="px-7 py-3 bg-[#D12730] hover:bg-[#B81F28] text-white rounded-xl text-sm font-semibold transition-colors inline-flex items-center gap-2 shadow-sm cursor-pointer"
                  >
                    <Camera size={16} />
                    <span>{language === 'id' ? 'Ambil Selfie / Unggah Foto Wajah' : 'Capture / Upload Face Photo'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => setActiveTab('all')}
                    className="px-5 py-3 bg-[#FAF7F0] dark:bg-[#1E1F22] border border-[#2B2B2B]/15 dark:border-white/15 hover:bg-[#F1F3F4] dark:hover:bg-[#33363C] text-[#1E2D4D] dark:text-[#E3E3E3] rounded-xl text-sm font-semibold transition-colors cursor-pointer"
                  >
                    {language === 'id' ? 'Jelajahi & Tandai Manual' : 'Browse & Self-Tag'}
                  </button>
                </div>
              </div>
            ) : personalMedia.length === 0 ? (
              <div className="bg-white dark:bg-[#282A2E] rounded-3xl border border-[#2B2B2B]/10 dark:border-white/10 p-8 sm:p-10 text-center max-w-xl mx-auto shadow-[0_14px_34px_-20px_rgba(24,34,52,0.12)]">
                <div className="w-14 h-14 rounded-2xl bg-[#FFD100]/25 dark:bg-[#FFD100]/15 text-[#1E2D4D] dark:text-[#F7C65B] flex items-center justify-center mx-auto mb-4">
                  <Sparkles size={26} />
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-extrabold mb-2 text-[#1E2D4D] dark:text-[#E3E3E3]">
                  {t("No matching photos yet")}
                </h2>
                <p className="text-sm text-[#5C6573] dark:text-[#9AA0A6] mb-5 leading-relaxed">
                  {t("We have not found a match among")} {event.mediaCount || 0} {t("items at this event. The photographer may still be uploading photos.")}
                </p>
                <p className="text-xs text-[#2B2B2B] dark:text-[#C4C7C5] mb-6 max-w-md mx-auto bg-[#FAF7F0] dark:bg-[#1E1F22] p-3.5 rounded-xl border border-[#2B2B2B]/10 dark:border-white/10 leading-relaxed">
                  {language === 'id'
                    ? 'Tips: Pastikan wajah terlihat jelas dengan pencahayaan cukup, atau ubah tingkat kemiripan ke "Longgar".'
                    : 'Tip: Ensure your face is clearly lit without occlusion, or switch matching sensitivity to "Broader".'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-2.5">
                  <button
                    onClick={handleOpenBooth}
                    className="px-4 py-2.5 bg-[#D12730] hover:bg-[#B81F28] text-white rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Camera size={14} />
                    <span>{language === 'id' ? 'Ambil Ulang Selfie' : 'Retake Selfie'}</span>
                  </button>
                  <button
                    onClick={() => setSensitivity(0.65)}
                    className="px-4 py-2.5 bg-white dark:bg-[#1E1F22] border border-[#2B2B2B]/15 dark:border-white/15 hover:bg-[#FAF7F0] dark:hover:bg-[#33363C] text-[#2B2B2B] dark:text-[#E3E3E3] rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    {t("Try broader matching")}
                  </button>
                  <button
                    onClick={() => setActiveTab('all')}
                    className="px-4 py-2.5 bg-[#425D9A] hover:bg-[#354C82] text-white rounded-xl text-xs font-semibold cursor-pointer"
                  >
                    {t("Browse all event photos")}
                  </button>
                </div>
              </div>
            ) : (
              <div>
                {(personalStatus?.needsFaceScan || !user.hasScannedFace) && (
                  <div className="mb-4 p-3.5 rounded-2xl bg-[#FAF7F0] dark:bg-[#282A2E] border border-[#84254F]/20 dark:border-[#F48FB1]/25 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 text-xs">
                    <div className="flex items-center gap-2.5 text-[#1E2D4D] dark:text-[#E3E3E3]">
                      <Sparkles size={16} className="text-[#84254F] dark:text-[#F48FB1] shrink-0" />
                      <span>
                        {language === 'id'
                          ? 'Menampilkan foto yang ditandai untuk Anda. Ingin mencari foto lainnya secara otomatis?'
                          : 'Showing photos tagged for you. Want AI to automatically scan more photos?'}
                      </span>
                    </div>
                    <button
                      type="button"
                      onClick={handleOpenBooth}
                      className="inline-flex items-center justify-center gap-1.5 px-3.5 py-1.5 rounded-xl bg-[#84254F] hover:bg-[#6E1D41] text-white font-bold text-xs shrink-0 cursor-pointer transition-colors"
                    >
                      <Camera size={13} />
                      <span>{language === 'id' ? 'Scan Wajah Sekarang' : 'Scan Face Now'}</span>
                    </button>
                  </div>
                )}

                <div className="mb-4 text-xs text-[#5C6573] dark:text-[#9AA0A6] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <span>
                      {t("Found")} <strong className="text-[#1E2D4D] dark:text-[#E3E3E3]">{personalMedia.length}</strong> {t("photos & videos matching your face")}
                    </span>
                    {personalMedia.length > 0 && (
                      <div className="inline-flex items-center gap-1 bg-white dark:bg-[#282A2E] border border-[#2B2B2B]/10 dark:border-white/10 rounded-xl p-1 text-xs">
                        <button
                          onClick={() => setFeedbackFilter('all')}
                          className={`px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                            feedbackFilter === 'all' ? 'bg-[#1E2D4D] dark:bg-[#004A77] text-white' : 'text-[#5C6573] dark:text-[#9AA0A6] hover:text-[#1E2D4D] dark:hover:text-white'
                          }`}
                        >
                          {t("All Matches")}
                        </button>
                        <button
                          onClick={() => setFeedbackFilter('confirmed')}
                          className={`px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                            feedbackFilter === 'confirmed' ? 'bg-emerald-600 text-white' : 'text-[#5C6573] dark:text-[#9AA0A6] hover:text-[#1E2D4D] dark:hover:text-white'
                          }`}
                        >
                          {t("Confirmed Only")}
                        </button>
                        <button
                          onClick={() => setFeedbackFilter('hide_rejected')}
                          className={`px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                            feedbackFilter === 'hide_rejected' ? 'bg-[#425D9A] text-white' : 'text-[#5C6573] dark:text-[#9AA0A6] hover:text-[#1E2D4D] dark:hover:text-white'
                          }`}
                        >
                          {t("Hide Rejected")}
                        </button>
                      </div>
                    )}
                  </div>
                  {personalMedia.length > 0 && (
                    <button
                      onClick={selectAllVisible}
                      className="px-3.5 py-1.5 bg-white dark:bg-[#282A2E] border border-[#2B2B2B]/15 dark:border-white/15 hover:bg-[#FAF7F0] dark:hover:bg-[#33363C] rounded-xl text-xs font-semibold text-[#1E2D4D] dark:text-[#E3E3E3] transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckSquare size={13} className="text-[#425D9A] dark:text-[#8AB4F8]" />
                      <span>{personalMedia.every((m) => selectedIds.includes(m.id)) ? t("Deselect all") : t("Select all")}</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {personalMedia
                    .filter((m) => {
                      if (feedbackFilter === 'confirmed') return m.userFeedback === 'CONFIRMED';
                      if (feedbackFilter === 'hide_rejected') return m.userFeedback !== 'REJECTED';
                      return true;
                    })
                    .map((m) => {
                      const isSelected = selectedIds.includes(m.id);
                      return (
                        <div
                          key={m.id}
                          role="button"
                          tabIndex={0}
                          aria-label={t('Open photo')}
                          onKeyDown={(evt) => {
                            if (evt.key === 'Enter' || evt.key === ' ') {
                              evt.preventDefault();
                              openMediaViewer(m);
                            }
                          }}
                          onClick={() => openMediaViewer(m)}
                          className={`group relative bg-white dark:bg-[#282A2E] rounded-2xl overflow-hidden border cursor-pointer shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all aspect-square ${
                            isSelected ? 'ring-2 ring-[#425D9A] dark:ring-[#8AB4F8] border-[#425D9A] dark:border-[#8AB4F8]' : 'border-[#2B2B2B]/10 dark:border-white/10'
                          } ${m.userFeedback === 'REJECTED' ? 'opacity-55' : ''}`}
                        >
                          <img
                            src={`${API_BASE}${m.thumbnailUrl}`}
                            alt="Matched Moment"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            loading="lazy"
                          />

                          <button
                            aria-label={isSelected ? t("Deselect") : t("Select")}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              toggleSelectMedia(m.id);
                            }}
                            className="cam-icon-button !min-w-[34px] !min-h-[34px] w-[34px] h-[34px] absolute top-2.5 left-2.5 z-10 rounded-lg bg-black/45 hover:bg-black/70 text-white backdrop-blur-xs transition-colors"
                            title={isSelected ? t("Deselect") : t("Select")}
                          >
                            {isSelected ? (
                              <CheckSquare size={15} className="text-[#FFD100]" />
                            ) : (
                              <Square size={15} className="text-white opacity-90" />
                            )}
                          </button>

                          {m.userFeedback === 'CONFIRMED' && (
                            <div className="absolute top-2.5 left-12 z-10 px-2 py-0.5 rounded-md bg-emerald-600/95 text-white text-[10px] font-semibold flex items-center gap-1 shadow-xs">
                              <Check size={10} className="stroke-[3]" />
                              <span>{t("Confirmed Match")}</span>
                            </div>
                          )}
                          {m.userFeedback === 'REJECTED' && (
                            <div className="absolute top-2.5 left-12 z-10 px-2 py-0.5 rounded-md bg-[#D12730]/95 text-white text-[10px] font-semibold flex items-center gap-1 shadow-xs">
                              <X size={10} className="stroke-[3]" />
                              <span>{t("Match Rejected")}</span>
                            </div>
                          )}

                          <button
                            aria-label={m.isFavorited ? t("Remove from favorites") : t("Add to favorites")}
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleToggleFavorite(m);
                            }}
                            className="cam-icon-button !min-w-[34px] !min-h-[34px] w-[34px] h-[34px] absolute top-2.5 right-2.5 z-10 rounded-lg bg-black/45 hover:bg-black/70 text-white backdrop-blur-xs transition-colors"
                            title={m.isFavorited ? t("Remove from favorites") : t("Add to favorites")}
                          >
                            <Heart size={15} className={m.isFavorited ? 'fill-rose-500 text-rose-500' : 'text-white'} />
                          </button>

                          {(m.matchSource === 'USER_CONFIRMED' || m.matchSource === 'MANUAL_INDEX' || typeof m.similarityScore === 'number' || typeof m.confidenceScore === 'number') && (
                            <div
                              className={`absolute bottom-2.5 left-2.5 px-2.5 py-1 text-white text-[10px] font-semibold rounded-lg backdrop-blur-xs ${
                                m.matchSource === 'USER_CONFIRMED'
                                  ? 'bg-emerald-700/90'
                                  : m.matchSource === 'MANUAL_INDEX'
                                  ? 'bg-[#174C48]/90'
                                  : 'bg-[#1E2D4D]/85'
                              }`}
                              title={language === 'id' ? 'Sumber pencocokan foto' : 'Photo match source'}
                            >
                              {m.matchSource === 'USER_CONFIRMED'
                                ? language === 'id'
                                  ? '✓ Anda di sini'
                                  : '✓ Tagged by you'
                                : m.matchSource === 'MANUAL_INDEX'
                                ? language === 'id'
                                  ? '✓ Terindeks'
                                  : '✓ Indexed'
                                : language === 'id'
                                ? `Mirip ${m.similarityScore ?? m.confidenceScore}%`
                                : `${m.similarityScore ?? m.confidenceScore}% match`}
                            </div>
                          )}
                          {m.type === 'VIDEO' && (
                            <div className="absolute bottom-2.5 right-2.5 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center backdrop-blur-xs">
                              <Play size={13} fill="white" />
                            </div>
                          )}
                        </div>
                      );
                    })}
                </div>
              </div>
            )}
          </div>
        )}

        {/* TAB 2: ALL EVENT MEDIA — GOOGLE DRIVE EXPLORER + PROGRESSIVE INFINITE SCROLL */}
        {activeTab === 'all' && (
          <div className="space-y-5">
            {/* Google Drive-Style Subfolders Row */}
            {!allMediaLoading && folders.length > 0 && !searchQuery && !favoritesOnly && (
              <div className="space-y-2.5">
                <div className="flex items-center justify-between text-xs font-bold text-[#444746] dark:text-[#C4C7C5] px-0.5">
                  <span>
                    {language === 'id' ? `Folder (${folders.length})` : `Folders (${folders.length})`}
                  </span>
                </div>
                <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-3 xl:grid-cols-4 2xl:grid-cols-5 gap-2.5 sm:gap-3">
                  {folders.map((fld) => {
                    const folderHref = buildEventUrl({ folder: fld.path, file: null, tab: 'all' });
                    return (
                      <a
                        key={fld.path}
                        href={folderHref}
                        onClick={(e) => {
                          if (!e.metaKey && !e.ctrlKey && !e.shiftKey && !e.altKey) {
                            e.preventDefault();
                            navigateToFolder(fld.path);
                          }
                        }}
                        className="group flex items-center gap-3 px-3.5 py-2.5 rounded-xl bg-[#F4F3EF] dark:bg-[#282A2E] hover:bg-[#E7E4DC] dark:hover:bg-[#33363C] border border-transparent hover:border-[#2B2B2B]/10 dark:hover:border-white/10 transition-colors text-left"
                      >
                        <span className="w-9 h-9 rounded-lg bg-[#174C48]/15 dark:bg-[#8BEBD3]/15 text-[#174C48] dark:text-[#8BEBD3] flex items-center justify-center shrink-0">
                          <Folder size={19} className="fill-[#174C48]/80 dark:fill-[#8BEBD3]/80 text-[#174C48] dark:text-[#8BEBD3]" />
                        </span>
                        <div className="min-w-0 flex-1">
                          <div className="text-[13px] font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate group-hover:text-[#174C48] dark:group-hover:text-[#8BEBD3]">
                            {fld.name}
                          </div>
                          <div className="text-[11px] text-[#5F6368] dark:text-[#9AA0A6] mt-0.5">
                            {fld.photoCount > 0 && `${fld.photoCount} ${language === 'id' ? 'foto' : 'photos'}`}
                            {fld.photoCount > 0 && fld.videoCount > 0 && ' · '}
                            {fld.videoCount > 0 && `${fld.videoCount} video`}
                          </div>
                        </div>
                        <ChevronRight size={15} className="text-[#5F6368]/65 dark:text-[#9AA0A6]/65 group-hover:text-[#174C48] dark:group-hover:text-[#8BEBD3] group-hover:translate-x-0.5 transition-all shrink-0" />
                      </a>
                    );
                  })}
                </div>
              </div>
            )}

            {/* Files Section */}
            {allMediaLoading ? (
              <div className="space-y-3">
                <div className="h-4 w-44 rounded bg-[#ECEAE4] dark:bg-[#282A2E] animate-pulse" />
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 min-[1800px]:grid-cols-7 gap-2.5 sm:gap-3">
                  {Array.from({ length: 12 }).map((_, idx) => (
                    <div key={idx} className="bg-[#F4F3EF] dark:bg-[#282A2E] rounded-2xl p-2 space-y-2 animate-pulse">
                      <div className="h-5 px-1 flex items-center gap-2">
                        <div className="w-4 h-4 rounded bg-[#E4E1D9] dark:bg-[#33363C]" />
                        <div className="h-3 flex-1 rounded bg-[#E4E1D9] dark:bg-[#33363C]" />
                      </div>
                      <div className="aspect-[4/3] rounded-xl bg-[#E8E5DD] dark:bg-[#1E1F22]" />
                      <div className="h-4 px-1 flex items-center justify-between">
                        <div className="h-2.5 w-14 rounded bg-[#E4E1D9] dark:bg-[#33363C]" />
                        <div className="h-3 w-12 rounded bg-[#E4E1D9] dark:bg-[#33363C]" />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            ) : displayedAllMedia.length === 0 ? (
              <div className="bg-[#FAF9F6] dark:bg-[#282A2E] rounded-2xl border border-[#2B2B2B]/10 dark:border-white/10 p-10 text-center max-w-xl mx-auto">
                <div className="w-14 h-14 rounded-2xl bg-white dark:bg-[#1E1F22] border border-[#2B2B2B]/10 dark:border-white/10 text-[#425D9A] dark:text-[#8AB4F8] flex items-center justify-center mx-auto mb-4">
                  {favoritesOnly ? <Heart size={26} className="text-[#84254F] dark:text-[#F48FB1]" /> : <FolderOpen size={26} />}
                </div>
                <h2 className="font-display text-xl font-extrabold mb-2 text-[#1E2D4D] dark:text-[#E3E3E3]">
                  {favoritesOnly
                    ? language === 'id'
                      ? 'Belum ada foto favorit'
                      : 'No starred items yet'
                    : searchQuery
                    ? language === 'id'
                      ? 'File tidak ditemukan'
                      : 'No matching files'
                    : t("The memories are on their way")}
                </h2>
                <p className="text-sm text-[#5F6368] dark:text-[#9AA0A6]">
                  {favoritesOnly
                    ? language === 'id'
                      ? 'Klik ikon hati pada foto atau video yang Anda sukai untuk menyimpannya di Favorit.'
                      : 'Tap the heart icon on any photo or video to collect your favorites here.'
                    : searchQuery
                    ? language === 'id'
                      ? `Tidak ada foto atau video yang cocok dengan "${searchQuery}".`
                      : `No photos or videos matched "${searchQuery}".`
                    : t("The photographer has not uploaded photos or videos for this event yet.")}
                </p>
                {(searchQuery || currentFolder || mediaTypeFilter !== 'ALL' || favoritesOnly) && (
                  <button
                    type="button"
                    onClick={() => {
                      setSearchInput('');
                      setSearchQuery('');
                      setFavoritesOnly(false);
                      navigateToFolder('');
                      setMediaTypeFilter('ALL');
                    }}
                    className="mt-4 px-4 py-2 rounded-full bg-[#174C48] dark:bg-[#004A77] text-white dark:text-[#C2E7FF] text-xs font-bold cursor-pointer"
                  >
                    {language === 'id' ? 'Reset filter & kembali ke semua file' : 'Reset filters'}
                  </button>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[#5F6368] dark:text-[#9AA0A6] px-0.5">
                  <div className="flex flex-wrap items-center gap-x-2.5 gap-y-0.5">
                    <span className="font-bold text-[#444746] dark:text-[#C4C7C5]">
                      {language === 'id' ? (
                        <>
                          File <span className="font-normal text-[#5F6368] dark:text-[#9AA0A6]">· Menampilkan</span>{' '}
                          <strong className="text-[#1F1F1F] dark:text-[#E3E3E3]">{allMedia.length}</strong>{' '}
                          <span className="font-normal text-[#5F6368] dark:text-[#9AA0A6]">dari</span>{' '}
                          <strong className="text-[#1F1F1F] dark:text-[#E3E3E3]">{allMediaTotal}</strong>{' '}
                          <span className="font-normal text-[#5F6368] dark:text-[#9AA0A6]">item{currentFolder ? ` di ${currentFolder}` : ''}</span>
                        </>
                      ) : (
                        <>
                          Files <span className="font-normal text-[#5F6368] dark:text-[#9AA0A6]">· Showing</span>{' '}
                          <strong className="text-[#1F1F1F] dark:text-[#E3E3E3]">{allMedia.length}</strong>{' '}
                          <span className="font-normal text-[#5F6368] dark:text-[#9AA0A6]">of</span>{' '}
                          <strong className="text-[#1F1F1F] dark:text-[#E3E3E3]">{allMediaTotal}</strong>{' '}
                          <span className="font-normal text-[#5F6368] dark:text-[#9AA0A6]">items</span>
                        </>
                      )}
                    </span>
                    <span className="hidden lg:inline text-[11px] text-[#5F6368]/80 dark:text-[#9AA0A6]/80">
                      {language === 'id'
                        ? '· Klik pilih · Klik 2× buka · Tahan / Klik kanan menu · Ctrl+A pilih semua'
                        : '· Click select · Double-click open · Hold / Right-click menu · Ctrl+A select all'}
                    </span>
                    <span className="sm:hidden text-[10.5px] text-[#5F6368]/80 dark:text-[#9AA0A6]/80">
                      {language === 'id' ? '· Tahan foto untuk pilih & menu' : '· Hold photo for menu'}
                    </span>
                  </div>
                  {currentFolder && (
                    <button
                      type="button"
                      onClick={() => {
                        const parts = currentFolder.split('/').filter(Boolean);
                        parts.pop();
                        navigateToFolder(parts.join('/'));
                      }}
                      className="inline-flex items-center gap-1 text-[#174C48] dark:text-[#8BEBD3] font-bold hover:underline cursor-pointer"
                    >
                      <ArrowLeft size={13} />
                      <span>{language === 'id' ? 'Naik ke folder induk' : 'Up one folder'}</span>
                    </button>
                  )}
                </div>

                {/* AUTHENTIC GOOGLE DRIVE INSET CARD GRID VIEW (Click Select, Double-Click Open, Hold/Right-Click Menu, Marquee Drag) */}
                <div
                  ref={filesGridRef}
                  onPointerDown={handleGridMarqueeStart}
                  onClick={(e) => {
                    if (marqueeJustFinishedRef.current) {
                      marqueeJustFinishedRef.current = false;
                      return;
                    }
                    const target = e.target as HTMLElement | null;
                    if (!target?.closest('[data-drive-media-id], button, a, input, select')) {
                      setSelectedIds([]);
                      setFocusedMediaId(null);
                      setContextMenu(null);
                    }
                  }}
                >
                {viewMode === 'grid' ? (
                  <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-4 xl:grid-cols-5 2xl:grid-cols-6 min-[1800px]:grid-cols-7 gap-2.5 sm:gap-3">
                    {displayedAllMedia.map((m) => {
                      const isSelected = selectedIds.includes(m.id);
                      const isFocused = focusedMediaId === m.id;
                      const isJustCopied = copiedFileId === m.id;
                      const { fileName, folderPath, sizeLabel } = parseMediaDisplay(m);
                      const directDownloadHref = m.driveDownloadUrl || getMediaOriginalDownloadUrl(m.id, accessKey);
                      const filePageHref = buildEventUrl({ file: m.id });
                      const handleTitleLinkClick = (e: React.MouseEvent<HTMLAnchorElement>) => {
                        e.stopPropagation();
                        if (longPressTriggeredRef.current) {
                          longPressTriggeredRef.current = false;
                          e.preventDefault();
                          return;
                        }
                        if (e.metaKey || e.ctrlKey) return; // Allow native open-in-new-tab on Ctrl/Cmd+Click on filename link
                        if (e.shiftKey) {
                          e.preventDefault();
                          selectMediaItem(m, { shiftKey: true });
                          return;
                        }
                        e.preventDefault();
                        openMediaViewer(m);
                      };
                      return (
                        <div
                          key={m.id}
                          data-drive-media-id={m.id}
                          onPointerDown={(e) => startLongPress(m, e)}
                          onPointerMove={moveLongPress}
                          onPointerUp={cancelLongPress}
                          onPointerCancel={cancelLongPress}
                          onPointerLeave={cancelLongPress}
                          onContextMenu={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            cancelLongPress();
                            openDriveContextMenu(m, e.clientX, e.clientY);
                          }}
                          onClick={(e) => handleDriveItemClick(m, e)}
                          onDoubleClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setContextMenu(null);
                            openMediaViewer(m);
                          }}
                          style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
                          className={`group flex flex-col rounded-2xl p-2 transition-all border select-none cursor-pointer ${
                            isSelected
                              ? 'bg-[#DCEBFA] dark:bg-[#1E3A5F] border-[#1A73E8] dark:border-[#8AB4F8] ring-1 ring-[#1A73E8] dark:ring-[#8AB4F8]'
                              : isFocused
                              ? 'bg-[#EAE7DF] dark:bg-[#33363C] border-[#1A73E8]/60 dark:border-[#8AB4F8]/60'
                              : 'bg-[#F4F3EF] dark:bg-[#282A2E] hover:bg-[#EAE7DF] dark:hover:bg-[#33363C] border-transparent hover:border-[#2B2B2B]/10 dark:hover:border-white/10'
                          }`}
                        >
                          {/* Google Drive Card Header: Icon/Select Toggle + Filename + 3-Dots Context Menu */}
                          <div className="px-0.5 sm:px-1 pb-1.5 flex items-center gap-1.5 min-w-0">
                            <button
                              aria-label={isSelected ? t("Deselect") : t("Select")}
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                toggleSelectMedia(m.id);
                              }}
                              title={isSelected ? t("Deselect") : t("Select")}
                              className="shrink-0 w-5 h-5 rounded flex items-center justify-center cursor-pointer"
                            >
                              {isSelected ? (
                                <CheckSquare size={15} className="text-[#1A73E8] dark:text-[#8AB4F8]" />
                              ) : selectedIds.length > 0 ? (
                                <Square size={14} className="text-[#5F6368] dark:text-[#9AA0A6]" />
                              ) : (
                                <>
                                  {m.type === 'VIDEO' ? (
                                    <Film size={14} className="text-[#D93025] dark:text-[#F28B82] sm:group-hover:hidden" />
                                  ) : (
                                    <ImageIcon size={14} className="text-[#D93025] dark:text-[#F28B82] sm:group-hover:hidden" />
                                  )}
                                  <Square size={14} className="hidden sm:group-hover:block text-[#5F6368] dark:text-[#9AA0A6]" />
                                </>
                              )}
                            </button>
                            <a
                              href={filePageHref}
                              draggable={false}
                              onClick={handleTitleLinkClick}
                              className="text-[11.5px] sm:text-[12.5px] font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate flex-1 hover:underline"
                              title={m.originalName || fileName}
                            >
                              {fileName}
                            </a>
                            <button
                              type="button"
                              aria-label={language === 'id' ? 'Menu lainnya' : 'More actions'}
                              title={language === 'id' ? 'Menu lainnya (atau tahan / klik kanan)' : 'More actions'}
                              onClick={(e) => {
                                e.stopPropagation();
                                const rect = e.currentTarget.getBoundingClientRect();
                                openDriveContextMenu(m, rect.left - 210, rect.bottom + 6);
                              }}
                              className="shrink-0 w-6 h-6 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                            >
                              <MoreVertical size={14} />
                            </button>
                          </div>

                          {/* Google Drive Signature Inset Rounded Thumbnail (Click selects on desktop, Double-Click opens; Tap opens on mobile) */}
                          <div className="relative aspect-[4/3] rounded-xl overflow-hidden bg-white dark:bg-[#131314] shadow-[0_1px_2px_rgba(0,0,0,0.06)]">
                            <img
                              src={`${API_BASE}${m.thumbnailUrl}`}
                              alt={fileName}
                              draggable={false}
                              className="w-full h-full object-cover group-hover:scale-[1.02] transition-transform duration-300 pointer-events-none"
                              loading="lazy"
                            />
                            {m.type === 'VIDEO' && (
                              <div className="absolute inset-0 flex items-center justify-center bg-black/15 group-hover:bg-black/25 transition-colors pointer-events-none">
                                <span className="w-9 h-9 sm:w-10 sm:h-10 rounded-full bg-black/65 text-white flex items-center justify-center backdrop-blur-xs shadow-md">
                                  <Play size={15} fill="white" className="ml-0.5" />
                                </span>
                              </div>
                            )}
                            {/* Desktop subtle 1-click preview eye button on hover */}
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                openMediaViewer(m);
                              }}
                              aria-label={language === 'id' ? 'Pratinjau cepat' : 'Quick preview'}
                              title={language === 'id' ? 'Pratinjau' : 'Preview'}
                              className="hidden sm:flex absolute top-1.5 right-1.5 w-7 h-7 rounded-full bg-black/55 hover:bg-black/80 text-white items-center justify-center opacity-0 group-hover:opacity-100 transition-opacity backdrop-blur-xs cursor-pointer"
                            >
                              <Eye size={13.5} />
                            </button>
                            {m.userFeedback === 'CONFIRMED' && (
                              <span className="absolute top-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-emerald-600/95 text-white text-[9.5px] font-bold flex items-center gap-0.5 shadow-sm backdrop-blur-xs pointer-events-none">
                                <Check size={9.5} className="stroke-[3]" />
                                <span>{language === 'id' ? 'Ada Anda' : 'You'}</span>
                              </span>
                            )}
                            {m.isBoothMedia ? (
                              <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-[#84254F]/90 text-[#FFF8DD] text-[9px] font-bold tracking-wide backdrop-blur-xs pointer-events-none">
                                BOOTH
                              </span>
                            ) : m.driveUrl ? (
                              <span className="absolute bottom-1.5 left-1.5 px-1.5 py-0.5 rounded-md bg-black/50 text-white/95 text-[9px] font-mono font-semibold backdrop-blur-xs pointer-events-none">
                                HD
                              </span>
                            ) : null}
                          </div>

                          {/* Subtle Drive Metadata & 1-Tap Quick Actions */}
                          <div className="px-0.5 sm:px-1 pt-1.5 flex items-center justify-between gap-1 text-[10px] sm:text-[10.5px] text-[#5F6368] dark:text-[#9AA0A6]">
                            <div className="min-w-0 flex-1">
                              {!currentFolder && folderPath ? (
                                <span className="flex items-center gap-1 font-medium text-[#444746] dark:text-[#C4C7C5] min-w-0">
                                  <Folder size={10} className="shrink-0 text-[#5F6368] dark:text-[#9AA0A6]" />
                                  <span className="truncate">{folderPath}</span>
                                </span>
                              ) : (
                                <span className="block font-mono truncate">{sizeLabel || (m.type === 'VIDEO' ? 'Video' : 'Foto')}</span>
                              )}
                            </div>

                            <div className="flex items-center gap-0 sm:gap-0.5 shrink-0">
                              <a
                                href={directDownloadHref}
                                target="_blank"
                                rel="noreferrer"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  trackSingleMediaDownload(m, 'grid-card');
                                }}
                                title={language === 'id' ? 'Unduh HD' : 'Download HD'}
                                aria-label={language === 'id' ? 'Unduh HD' : 'Download HD'}
                                className="w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#174C48] dark:hover:text-[#8BEBD3] hover:bg-black/10 dark:hover:bg-white/10 transition-colors"
                              >
                                <Download size={12} />
                              </a>
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  void handleCopySelectedLinks([m]);
                                }}
                                title={language === 'id' ? 'Salin link file ini' : 'Copy file link'}
                                aria-label={language === 'id' ? 'Salin link file ini' : 'Copy file link'}
                                className="w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#425D9A] dark:hover:text-[#8AB4F8] hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
                              >
                                {isJustCopied ? <Check size={12} className="text-emerald-600 dark:text-emerald-400" /> : <Link2 size={12} />}
                              </button>
                              <button
                                type="button"
                                aria-label={m.isFavorited ? t("Remove from favorites") : t("Add to favorites")}
                                onClick={(e) => {
                                  e.stopPropagation();
                                  handleToggleFavorite(m);
                                }}
                                title={m.isFavorited ? t("Remove from favorites") : t("Add to favorites")}
                                className="w-5 h-5 sm:w-6 sm:h-6 rounded-full flex items-center justify-center text-[#5F6368] dark:text-[#9AA0A6] hover:text-rose-600 dark:hover:text-rose-400 hover:bg-black/10 dark:hover:bg-white/10 transition-colors cursor-pointer"
                              >
                                <Heart size={12} className={m.isFavorited ? 'fill-rose-500 text-rose-500' : ''} />
                              </button>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                ) : (
                  /* GOOGLE DRIVE LIST VIEW (Classic Table with Select, Hold, Right-Click & Double-Click) */
                  <div className="bg-white dark:bg-[#1E1F22] rounded-xl border border-[#2B2B2B]/10 dark:border-white/10 overflow-hidden select-none">
                    <div className="overflow-x-auto">
                      <table className="w-full text-left text-xs">
                        <thead className="bg-[#F8F7F4] dark:bg-[#282A2E] border-b border-[#2B2B2B]/10 dark:border-white/10 text-[11px] font-bold text-[#444746] dark:text-[#C4C7C5]">
                          <tr>
                            <th className="py-2.5 pl-3 pr-2 w-9">
                              <button
                                type="button"
                                onClick={selectAllVisible}
                                className="text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1A73E8] dark:hover:text-[#8AB4F8] cursor-pointer"
                                aria-label={t("Select all")}
                              >
                                {allMedia.every((m) => selectedIds.includes(m.id)) ? (
                                  <CheckSquare size={15} className="text-[#1A73E8] dark:text-[#8AB4F8]" />
                                ) : (
                                  <Square size={15} />
                                )}
                              </button>
                            </th>
                            <th className="py-2.5 px-2">{language === 'id' ? 'Nama' : 'Name'}</th>
                            <th className="py-2.5 px-3 hidden md:table-cell">{language === 'id' ? 'Folder' : 'Folder'}</th>
                            <th className="py-2.5 px-3 hidden sm:table-cell">{language === 'id' ? 'Ukuran' : 'Size'}</th>
                            <th className="py-2.5 px-3 hidden lg:table-cell">{language === 'id' ? 'Tipe' : 'Type'}</th>
                            <th className="py-2.5 pl-2 pr-3 text-right">{language === 'id' ? 'Aksi' : 'Actions'}</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#2B2B2B]/10 dark:divide-white/10">
                          {displayedAllMedia.map((m) => {
                            const isSelected = selectedIds.includes(m.id);
                            const isJustCopied = copiedFileId === m.id;
                            const { fileName, folderPath, sizeLabel } = parseMediaDisplay(m);
                            const directDownloadHref = m.driveDownloadUrl || getMediaOriginalDownloadUrl(m.id, accessKey);
                            const filePageHref = buildEventUrl({ file: m.id });
                            return (
                              <tr
                                key={m.id}
                                data-drive-media-id={m.id}
                                onPointerDown={(e) => startLongPress(m, e)}
                                onPointerMove={moveLongPress}
                                onPointerUp={cancelLongPress}
                                onPointerCancel={cancelLongPress}
                                onPointerLeave={cancelLongPress}
                                onContextMenu={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  cancelLongPress();
                                  openDriveContextMenu(m, e.clientX, e.clientY);
                                }}
                                onClick={(e) => handleDriveItemClick(m, e)}
                                onDoubleClick={(e) => {
                                  e.preventDefault();
                                  e.stopPropagation();
                                  setContextMenu(null);
                                  openMediaViewer(m);
                                }}
                                style={{ WebkitTouchCallout: 'none', WebkitUserSelect: 'none' }}
                                className={`cursor-pointer transition-colors ${
                                  isSelected ? 'bg-[#DCEBFA]/85 dark:bg-[#1E3A5F]' : 'hover:bg-[#F4F3EF]/85 dark:hover:bg-[#282A2E]'
                                }`}
                              >
                                <td className="py-2 pl-3 pr-2" onClick={(e) => e.stopPropagation()}>
                                  <button
                                    type="button"
                                    onClick={() => toggleSelectMedia(m.id)}
                                    className="text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1A73E8] dark:hover:text-[#8AB4F8] cursor-pointer"
                                    aria-label={isSelected ? t("Deselect") : t("Select")}
                                  >
                                    {isSelected ? (
                                      <CheckSquare size={15} className="text-[#1A73E8] dark:text-[#8AB4F8]" />
                                    ) : (
                                      <Square size={15} />
                                    )}
                                  </button>
                                </td>
                                <td className="py-2 px-2">
                                  <a
                                    href={filePageHref}
                                    draggable={false}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      if (longPressTriggeredRef.current) {
                                        longPressTriggeredRef.current = false;
                                        e.preventDefault();
                                        return;
                                      }
                                      if (e.metaKey || e.ctrlKey) return;
                                      if (e.shiftKey) {
                                        e.preventDefault();
                                        selectMediaItem(m, { shiftKey: true });
                                        return;
                                      }
                                      e.preventDefault();
                                      openMediaViewer(m);
                                    }}
                                    className="flex items-center gap-2.5 min-w-0"
                                  >
                                    <div className="relative w-9 h-9 rounded-lg overflow-hidden bg-[#F4F3EF] dark:bg-[#131314] border border-[#2B2B2B]/10 dark:border-white/10 shrink-0">
                                      <img
                                        src={`${API_BASE}${m.thumbnailUrl}`}
                                        alt={fileName}
                                        draggable={false}
                                        className="w-full h-full object-cover pointer-events-none"
                                        loading="lazy"
                                      />
                                      {m.type === 'VIDEO' && (
                                        <span className="absolute inset-0 bg-black/35 flex items-center justify-center text-white">
                                          <Play size={11} fill="white" />
                                        </span>
                                      )}
                                    </div>
                                    <div className="min-w-0">
                                      <div className="font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate max-w-[180px] sm:max-w-[320px] flex items-center gap-1.5 hover:underline">
                                        {m.type === 'VIDEO' ? (
                                          <Film size={13} className="text-[#D93025] dark:text-[#F28B82] shrink-0" />
                                        ) : (
                                          <ImageIcon size={13} className="text-[#D93025] dark:text-[#F28B82] shrink-0" />
                                        )}
                                        <span className="truncate">{fileName}</span>
                                      </div>
                                      <div className="text-[10.5px] text-[#5F6368] dark:text-[#9AA0A6] md:hidden truncate">
                                        {folderPath || (language === 'id' ? 'Drive Acara' : 'Event Drive')}
                                        {sizeLabel ? ` · ${sizeLabel}` : ''}
                                      </div>
                                    </div>
                                  </a>
                                </td>
                                <td className="py-2 px-3 hidden md:table-cell text-[#5F6368] dark:text-[#9AA0A6]">
                                  {folderPath ? (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        navigateToFolder(folderPath.replace(/\s*\/\s*/g, '/'));
                                      }}
                                      className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md bg-[#F4F3EF] dark:bg-[#282A2E] hover:bg-[#174C48]/10 dark:hover:bg-[#8BEBD3]/15 text-[#444746] dark:text-[#C4C7C5] hover:text-[#174C48] dark:hover:text-[#8BEBD3] font-medium cursor-pointer"
                                    >
                                      <Folder size={11} />
                                      <span>{folderPath}</span>
                                    </button>
                                  ) : (
                                    <span className="text-[#5F6368]/60 dark:text-[#9AA0A6]/60">—</span>
                                  )}
                                </td>
                                <td className="py-2 px-3 hidden sm:table-cell font-mono text-[#5F6368] dark:text-[#9AA0A6]">
                                  {sizeLabel || '—'}
                                </td>
                                <td className="py-2 px-3 hidden lg:table-cell">
                                  <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-md text-[10.5px] font-semibold bg-[#F4F3EF] dark:bg-[#282A2E] text-[#444746] dark:text-[#C4C7C5]">
                                    {m.type === 'VIDEO' ? 'Video' : 'Foto'}
                                    {m.driveUrl ? ' · Drive HD' : ''}
                                  </span>
                                </td>
                                <td className="py-2 pl-2 pr-3 text-right" onClick={(e) => e.stopPropagation()}>
                                  <div className="inline-flex items-center gap-0.5">
                                    <button
                                      type="button"
                                      onClick={() => void handleCopySelectedLinks([m])}
                                      className="p-1.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#425D9A] dark:hover:text-[#8AB4F8] transition-colors cursor-pointer"
                                      title={language === 'id' ? 'Salin link file' : 'Copy file link'}
                                    >
                                      {isJustCopied ? <Check size={13} className="text-emerald-600 dark:text-emerald-400" /> : <Link2 size={13} />}
                                    </button>
                                    <a
                                      href={directDownloadHref}
                                      target="_blank"
                                      rel="noreferrer"
                                      onClick={() => trackSingleMediaDownload(m, 'list-row')}
                                      className="p-1.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#174C48] dark:hover:text-[#8BEBD3] transition-colors"
                                      title={language === 'id' ? 'Unduh HD' : 'Download HD'}
                                    >
                                      <Download size={13} />
                                    </a>
                                    <button
                                      type="button"
                                      onClick={() => handleToggleFavorite(m)}
                                      className="hidden sm:inline-flex p-1.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-[#5F6368] dark:text-[#9AA0A6] hover:text-rose-600 dark:hover:text-rose-400 transition-colors cursor-pointer"
                                      title={m.isFavorited ? t("Remove from favorites") : t("Add to favorites")}
                                    >
                                      <Heart size={13} className={m.isFavorited ? 'fill-rose-500 text-rose-500' : ''} />
                                    </button>
                                    <button
                                      type="button"
                                      aria-label={language === 'id' ? 'Menu lainnya' : 'More actions'}
                                      onClick={(e) => {
                                        const rect = e.currentTarget.getBoundingClientRect();
                                        openDriveContextMenu(m, rect.left - 210, rect.bottom + 6);
                                      }}
                                      className="p-1.5 rounded-full hover:bg-black/10 dark:hover:bg-white/10 text-[#5F6368] dark:text-[#9AA0A6] hover:text-[#1F1F1F] dark:hover:text-white transition-colors cursor-pointer"
                                      title={language === 'id' ? 'Menu lainnya' : 'More actions'}
                                    >
                                      <MoreVertical size={14} />
                                    </button>
                                  </div>
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
                </div>

                {/* PROGRESSIVE INFINITE SCROLL SENTINEL & SKELETON FOOTER (NO PAGINATION!) */}
                <div ref={loadMoreSentinelRef} className="pt-4">
                  {allMediaLoadingMore && (
                    <div className="space-y-3">
                      {viewMode === 'grid' && (
                        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-2.5 sm:gap-3.5">
                          {Array.from({ length: 5 }).map((_, idx) => (
                            <div key={idx} className="bg-[#F4F3EF] dark:bg-[#282A2E] rounded-2xl p-2 space-y-2 animate-pulse">
                              <div className="h-4 bg-[#E4E1D9] dark:bg-[#33363C] rounded" />
                              <div className="aspect-[4/3] rounded-xl bg-[#E8E5DD] dark:bg-[#1E1F22]" />
                              <div className="h-3 bg-[#E4E1D9] dark:bg-[#33363C] rounded w-2/3" />
                            </div>
                          ))}
                        </div>
                      )}
                      <div className="flex items-center justify-center gap-2 py-3 text-xs font-semibold text-[#5F6368] dark:text-[#9AA0A6]">
                        <Loader2 size={15} className="animate-spin text-[#174C48] dark:text-[#8BEBD3]" />
                        <span>
                          {language === 'id'
                            ? `Memuat file berikutnya… (${allMedia.length} / ${allMediaTotal})`
                            : `Loading more items… (${allMedia.length} / ${allMediaTotal})`}
                        </span>
                      </div>
                    </div>
                  )}

                  {!allMediaLoadingMore && allMediaHasMore && (
                    <div className="flex justify-center py-3">
                      <button
                        type="button"
                        onClick={() => void fetchMediaBatch(nextPageRef.current, true)}
                        className="px-5 py-2 rounded-full bg-[#F4F3EF] dark:bg-[#282A2E] hover:bg-[#EAE7DF] dark:hover:bg-[#33363C] border border-[#2B2B2B]/10 dark:border-white/10 text-xs font-bold text-[#1F1F1F] dark:text-[#E3E3E3] transition-colors cursor-pointer"
                      >
                        {language === 'id'
                          ? `Muat lebih banyak (${allMedia.length} / ${allMediaTotal})`
                          : `Load more (${allMedia.length} / ${allMediaTotal})`}
                      </button>
                    </div>
                  )}

                  {!allMediaHasMore && allMedia.length > 0 && (
                    <div className="flex flex-wrap items-center justify-center gap-3 py-4 text-xs text-[#5F6368] dark:text-[#9AA0A6]">
                      <span>
                        {language === 'id'
                          ? `Semua ${allMediaTotal} item telah ditampilkan`
                          : `All ${allMediaTotal} items shown`}
                      </span>
                      {allMedia.length > 15 && (
                        <button
                          type="button"
                          onClick={() => window.scrollTo({ top: 0, behavior: 'smooth' })}
                          className="inline-flex items-center gap-1 px-3 py-1 rounded-full bg-[#F4F3EF] dark:bg-[#282A2E] hover:bg-[#EAE7DF] dark:hover:bg-[#33363C] text-[#174C48] dark:text-[#8BEBD3] font-bold cursor-pointer"
                        >
                          <ArrowUp size={12} />
                          <span>{language === 'id' ? 'Ke atas' : 'Back to top'}</span>
                        </button>
                      )}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        )}
          </div>
        </section>
        </div>
      </main>

      {/* AUTHENTIC FULL-SCREEN GOOGLE DRIVE FILE VIEWER (Per-File URL Sync + Touch Swipe + Zoom Pill + Details Panel) */}
      {isViewerOpen && (() => {
        if (!selectedMedia) {
          return (
            <div className="fixed inset-0 z-50 bg-[#0F1115] text-[#E3E3E3] flex flex-col overflow-hidden">
              <div className="h-14 sm:h-16 px-2 sm:px-4 flex items-center justify-between gap-2 bg-gradient-to-b from-black/80 to-transparent shrink-0">
                <button
                  type="button"
                  onClick={closeMediaViewer}
                  aria-label={language === 'id' ? 'Kembali' : 'Back'}
                  className="w-10 h-10 rounded-full hover:bg-white/12 flex items-center justify-center text-white cursor-pointer"
                >
                  <ArrowLeft size={20} />
                </button>
                <span className="text-sm font-medium text-white/80 truncate flex-1">
                  {deepLinkError
                    ? language === 'id'
                      ? 'File tidak tersedia'
                      : 'File unavailable'
                    : language === 'id'
                    ? 'Membuka file…'
                    : 'Opening file…'}
                </span>
              </div>
              <div className="flex-1 flex flex-col items-center justify-center p-6 text-center gap-4">
                {deepLinkError ? (
                  <>
                    <div className="w-14 h-14 rounded-2xl bg-white/8 flex items-center justify-center text-[#F28B82]">
                      <FolderOpen size={26} />
                    </div>
                    <p className="text-sm text-white/80 max-w-sm">{deepLinkError}</p>
                    <button
                      type="button"
                      onClick={closeMediaViewer}
                      className="px-5 py-2 rounded-full bg-white text-[#111317] text-xs font-bold hover:bg-white/90 cursor-pointer"
                    >
                      {language === 'id' ? 'Kembali ke Drive Acara' : 'Back to Event Drive'}
                    </button>
                  </>
                ) : (
                  <div className="flex flex-col items-center gap-3">
                    <Loader2 size={28} className="animate-spin text-white/80" />
                    <span className="text-xs text-white/65">
                      {language === 'id' ? 'Memuat preview resolusi tinggi…' : 'Loading high-res preview…'}
                    </span>
                  </div>
                )}
              </div>
            </div>
          );
        }

        const { fileName, folderPath, sizeLabel } = parseMediaDisplay(selectedMedia);
        const hasPrev = selectedMediaIndex > 0 || (selectedMediaIndex < 0 && Boolean(deepLinkNeighbors.prevId));
        const hasNext =
          (selectedMediaIndex >= 0 && selectedMediaIndex < activeLightboxList.length - 1) ||
          (selectedMediaIndex < 0 && Boolean(deepLinkNeighbors.nextId));
        const totalInView =
          activeTab === 'all' ? Math.max(allMediaTotal, activeLightboxList.length) : activeLightboxList.length;
        const isCurrentCopied = copiedFileId === selectedMedia.id;
        const directDownloadHref =
          selectedMedia.driveDownloadUrl || getMediaOriginalDownloadUrl(selectedMedia.id, accessKey);
        const shareableFileUrl =
          typeof window !== 'undefined'
            ? `${window.location.origin}${buildEventUrl({ file: selectedMedia.id })}`
            : buildEventUrl({ file: selectedMedia.id });

        return (
          <div
            role="dialog"
            aria-modal="true"
            aria-label={fileName}
            className="fixed inset-0 z-50 bg-[#0F1115] text-[#E3E3E3] flex flex-col overflow-hidden select-none"
          >
            {/* Google Drive Top Viewer Bar — Single Clean Row (Back + File Icon + Name | Ghost Action Icons) */}
            <header className="h-14 sm:h-16 px-2 sm:px-4 flex items-center justify-between gap-2 bg-gradient-to-b from-black/85 via-black/50 to-transparent shrink-0 z-20">
              <div className="flex items-center gap-1.5 sm:gap-2.5 min-w-0 flex-1">
                <button
                  type="button"
                  onClick={closeMediaViewer}
                  aria-label={language === 'id' ? 'Tutup & kembali' : 'Close & go back'}
                  className="w-10 h-10 rounded-full hover:bg-white/12 active:bg-white/20 flex items-center justify-center text-white shrink-0 transition-colors cursor-pointer"
                >
                  <ArrowLeft size={20} />
                </button>
                <span className="w-7 h-7 rounded-md bg-[#EA4335]/18 text-[#F28B82] flex items-center justify-center shrink-0">
                  {selectedMedia.type === 'VIDEO' ? <Film size={15} /> : <ImageIcon size={15} />}
                </span>
                <div className="min-w-0 flex-1">
                  <div className="text-[13.5px] sm:text-[15px] font-medium text-white truncate leading-tight">
                    {fileName}
                  </div>
                  <div className="flex items-center gap-1.5 text-[10.5px] sm:text-[11px] text-white/55 truncate mt-0.5">
                    {folderPath && <span className="truncate">{folderPath}</span>}
                    {folderPath && sizeLabel && <span>·</span>}
                    {sizeLabel && <span className="font-mono shrink-0">{sizeLabel}</span>}
                    {(typeof selectedMedia.similarityScore === 'number' || typeof selectedMedia.confidenceScore === 'number') && (
                      <span className="px-1.5 py-0.5 bg-[#425D9A] text-white rounded text-[9.5px] font-semibold shrink-0">
                        {selectedMedia.similarityScore ?? selectedMedia.confidenceScore}%
                      </span>
                    )}
                  </div>
                </div>
              </div>

              {/* Clean Google Drive Icon Toolbar */}
              <div className="flex items-center gap-0 sm:gap-1 shrink-0">
                <a
                  href={directDownloadHref}
                  target={selectedMedia.driveUrl ? '_blank' : undefined}
                  rel={selectedMedia.driveUrl ? 'noreferrer' : undefined}
                  onClick={() => trackSingleMediaDownload(selectedMedia, 'viewer-header')}
                  title={language === 'id' ? 'Unduh Resolusi Asli (HD)' : 'Download Full Resolution (HD)'}
                  aria-label={language === 'id' ? 'Unduh HD' : 'Download HD'}
                  className="w-8 h-8 sm:w-10 sm:h-10 rounded-full hover:bg-white/12 active:bg-white/20 text-white/90 hover:text-white flex items-center justify-center transition-colors"
                >
                  <Download size={17} />
                </a>

                <button
                  type="button"
                  onClick={() => void handleCopyFileLink(selectedMedia)}
                  title={language === 'id' ? 'Salin link file ini' : 'Copy link to this file'}
                  aria-label={language === 'id' ? 'Salin link file' : 'Copy file link'}
                  className="w-8 h-8 sm:w-10 sm:h-10 rounded-full hover:bg-white/12 active:bg-white/20 text-white/90 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  {isCurrentCopied ? <Check size={17} className="text-emerald-400" /> : <Link2 size={17} />}
                </button>

                <button
                  type="button"
                  onClick={() => handleToggleFavorite(selectedMedia)}
                  title={selectedMedia.isFavorited ? t("Favorited") : t("Favorite")}
                  aria-label={selectedMedia.isFavorited ? t("Remove from favorites") : t("Add to favorites")}
                  className="w-8 h-8 sm:w-10 sm:h-10 rounded-full hover:bg-white/12 active:bg-white/20 text-white/90 hover:text-white flex items-center justify-center transition-colors cursor-pointer"
                >
                  <Heart size={17} className={selectedMedia.isFavorited ? 'fill-rose-500 text-rose-500' : ''} />
                </button>

                {selectedMedia.driveUrl && (
                  <a
                    href={selectedMedia.driveUrl}
                    target="_blank"
                    rel="noreferrer"
                    onClick={() => trackOpenInDrive(selectedMedia, 'viewer-header')}
                    title={language === 'id' ? 'Buka langsung di Google Drive' : 'Open directly in Google Drive'}
                    aria-label={language === 'id' ? 'Buka di Google Drive' : 'Open in Google Drive'}
                    className="w-8 h-8 sm:w-10 sm:h-10 rounded-full hover:bg-white/12 active:bg-white/20 text-white/90 hover:text-white flex items-center justify-center transition-colors"
                  >
                    <ExternalLink size={16} />
                  </a>
                )}

                <button
                  type="button"
                  onClick={() =>
                    setShowViewerInfo((v) => {
                      if (!v) {
                        trackGalleryEvent({
                          eventSlug: slug,
                          eventId: event?.id,
                          mediaId: selectedMedia.id,
                          action: 'MEDIA_INFO_OPEN',
                          metadata: { trigger: 'viewer-header' },
                        });
                      }
                      return !v;
                    })
                  }
                  title={language === 'id' ? 'Detail file' : 'File details'}
                  aria-label={language === 'id' ? 'Detail file' : 'File details'}
                  className={`w-8 h-8 sm:w-10 sm:h-10 rounded-full flex items-center justify-center transition-colors cursor-pointer ${
                    showViewerInfo
                      ? 'bg-white/20 text-white'
                      : 'hover:bg-white/12 text-white/85 hover:text-white'
                  }`}
                >
                  <Info size={17} />
                </button>
              </div>
            </header>

            {/* Full-Bleed Center Stage + Docked Desktop Details Sidebar (Zero overlap with Next arrow!) */}
            <div className="relative flex-1 min-h-0 flex overflow-hidden">
              <div
                className={`relative flex-1 min-w-0 min-h-0 flex items-center justify-center overflow-hidden ${
                  selectedMedia.type === 'VIDEO' ? 'px-2.5 sm:px-16' : 'px-0 sm:px-14'
                }`}
                onTouchStart={(e) => {
                  if (selectedMedia.type === 'VIDEO') {
                    touchStartRef.current = null;
                    return;
                  }
                  if (e.touches.length === 1 && zoomLevel === 1) {
                    touchStartRef.current = { x: e.touches[0].clientX, y: e.touches[0].clientY };
                  } else {
                    touchStartRef.current = null;
                  }
                }}
                onTouchEnd={(e) => {
                  if (selectedMedia.type === 'VIDEO' || !touchStartRef.current || zoomLevel !== 1) return;
                  const touch = e.changedTouches[0];
                  const dx = touch.clientX - touchStartRef.current.x;
                  const dy = touch.clientY - touchStartRef.current.y;
                  touchStartRef.current = null;
                  if (Math.abs(dx) > 48 && Math.abs(dx) > Math.abs(dy) * 1.35) {
                    if (dx < 0 && hasNext) navigateLightbox(1);
                    else if (dx > 0 && hasPrev) navigateLightbox(-1);
                  }
                }}
                onClick={() => {
                  if (showViewerInfo) setShowViewerInfo(false);
                }}
              >
                {hasPrev && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigateLightbox(-1);
                    }}
                    aria-label={language === 'id' ? 'File sebelumnya' : 'Previous file'}
                    className={`absolute left-2 sm:left-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/50 hover:bg-black/75 border border-white/15 text-white/90 hover:text-white items-center justify-center backdrop-blur-xs transition-all cursor-pointer ${
                      selectedMedia.type === 'VIDEO' ? 'hidden sm:flex' : 'flex'
                    }`}
                  >
                    <ChevronLeft size={22} />
                  </button>
                )}

                {selectedMedia.type === 'VIDEO' ? (
                  <div
                    className="w-full max-w-5xl flex flex-col items-center justify-center"
                    onClick={(e) => e.stopPropagation()}
                  >
                    {videoLoadError ? (
                      <div className="w-full aspect-video max-h-[64vh] sm:max-h-[78vh] bg-[#16181D] rounded-xl border border-white/15 shadow-2xl flex flex-col items-center justify-center p-6 text-center gap-3">
                        <Film size={32} className="text-white/55" />
                        <p className="text-sm font-semibold text-white">
                          {language === 'id'
                            ? 'Video tidak dapat diputar langsung di browser ini'
                            : 'Unable to play video natively in this browser'}
                        </p>
                        <div className="flex flex-wrap items-center justify-center gap-2 mt-1">
                          <a
                            href={directDownloadHref}
                            target={selectedMedia.driveUrl ? '_blank' : undefined}
                            rel={selectedMedia.driveUrl ? 'noreferrer' : undefined}
                            onClick={() => trackSingleMediaDownload(selectedMedia, 'video-fallback')}
                            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white text-[#111317] text-xs font-bold"
                          >
                            <Download size={14} />
                            <span>{language === 'id' ? 'Unduh Video HD' : 'Download Video HD'}</span>
                          </a>
                          {selectedMedia.driveUrl && (
                            <a
                              href={selectedMedia.driveUrl}
                              target="_blank"
                              rel="noreferrer"
                              onClick={() => trackOpenInDrive(selectedMedia, 'video-fallback')}
                              className="inline-flex items-center gap-1.5 px-4 py-2 rounded-full bg-white/15 hover:bg-white/25 text-white text-xs font-semibold"
                            >
                              <ExternalLink size={14} />
                              <span>{language === 'id' ? 'Buka di Google Drive' : 'Open in Google Drive'}</span>
                            </a>
                          )}
                        </div>
                      </div>
                    ) : (
                      <div className="relative w-full aspect-video max-h-[64vh] sm:max-h-[78vh] bg-black rounded-xl overflow-hidden border border-white/15 shadow-2xl flex items-center justify-center">
                        <video
                          key={selectedMedia.id}
                          src={getMediaVideoStreamUrl(selectedMedia.id, accessKey)}
                          poster={selectedMedia.thumbnailUrl ? `${API_BASE}${selectedMedia.thumbnailUrl}` : undefined}
                          controls
                          playsInline
                          preload="metadata"
                          onPlay={() => {
                            if (lastPlayedVideoIdRef.current !== selectedMedia.id) {
                              lastPlayedVideoIdRef.current = selectedMedia.id;
                              trackGalleryEvent({
                                eventSlug: slug,
                                eventId: event?.id,
                                mediaId: selectedMedia.id,
                                action: 'MEDIA_VIDEO_PLAY',
                                metadata: { fileName },
                              });
                            }
                          }}
                          onError={() => setVideoLoadError('playback-error')}
                          className="w-full h-full object-contain bg-black"
                        />
                      </div>
                    )}
                  </div>
                ) : (
                  <img
                    src={`${API_BASE}${selectedMedia.previewUrl}`}
                    alt={fileName}
                    draggable={false}
                    onDoubleClick={(e) => {
                      e.stopPropagation();
                      applyViewerZoom(zoomLevel > 1 ? 1 : 2, 'double-click');
                    }}
                    onClick={(e) => e.stopPropagation()}
                    style={{ transform: `scale(${zoomLevel})` }}
                    className={`max-w-full max-h-full w-auto h-auto object-contain transition-transform duration-200 ease-out ${
                      zoomLevel > 1 ? 'cursor-zoom-out' : 'cursor-zoom-in'
                    }`}
                  />
                )}

                {hasNext && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      navigateLightbox(1);
                    }}
                    aria-label={language === 'id' ? 'File berikutnya' : 'Next file'}
                    className={`absolute right-2 sm:right-4 top-1/2 -translate-y-1/2 z-20 w-10 h-10 sm:w-11 sm:h-11 rounded-full bg-black/50 hover:bg-black/75 border border-white/15 text-white/90 hover:text-white items-center justify-center backdrop-blur-xs transition-all cursor-pointer ${
                      selectedMedia.type === 'VIDEO' ? 'hidden sm:flex' : 'flex'
                    }`}
                  >
                    <ChevronRight size={22} />
                  </button>
                )}
              </div>

              {/* Google Drive Details Sheet: Solid dark contrast on mobile bottom-sheet & docked right sidebar on desktop */}
              {showViewerInfo && (
                <aside
                  onClick={(e) => e.stopPropagation()}
                  className="absolute inset-x-3 bottom-3 max-h-[68vh] sm:static sm:inset-auto sm:max-h-none sm:w-80 sm:my-2 sm:mr-3 shrink-0 bg-[#181A1F] border border-white/15 rounded-2xl p-4 overflow-y-auto shadow-2xl z-30 text-xs space-y-4"
                >
                  <div className="flex items-center justify-between gap-2 pb-2.5 border-b border-white/10">
                    <span className="font-semibold text-sm text-white">
                      {language === 'id' ? 'Detail File' : 'File Details'}
                    </span>
                    <button
                      type="button"
                      onClick={() => setShowViewerInfo(false)}
                      className="w-7 h-7 rounded-full hover:bg-white/10 flex items-center justify-center text-white/75 cursor-pointer"
                    >
                      <X size={15} />
                    </button>
                  </div>

                  <dl className="space-y-3 text-white/85">
                    <div>
                      <dt className="text-[10.5px] uppercase tracking-wider text-white/50 font-semibold">
                        {language === 'id' ? 'Nama File' : 'File Name'}
                      </dt>
                      <dd className="mt-0.5 text-white font-medium break-all">{fileName}</dd>
                    </div>
                    {folderPath && (
                      <div>
                        <dt className="text-[10.5px] uppercase tracking-wider text-white/50 font-semibold">
                          {language === 'id' ? 'Lokasi Folder' : 'Folder Path'}
                        </dt>
                        <dd className="mt-1">
                          <button
                            type="button"
                            onClick={() => {
                              setShowViewerInfo(false);
                              setSelectedMedia(null);
                              navigateToFolder(folderPath.replace(/\s*\/\s*/g, '/'));
                            }}
                            className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white/10 hover:bg-white/15 text-white font-medium cursor-pointer"
                          >
                            <Folder size={12} className="text-[#8BEBD3]" />
                            <span>{folderPath}</span>
                          </button>
                        </dd>
                      </div>
                    )}
                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <dt className="text-[10.5px] uppercase tracking-wider text-white/50 font-semibold">
                          {language === 'id' ? 'Tipe' : 'Type'}
                        </dt>
                        <dd className="mt-0.5 text-white font-medium">
                          {selectedMedia.type === 'VIDEO' ? 'Video' : 'Foto'}
                          {selectedMedia.driveUrl ? ' · Drive HD' : selectedMedia.isBoothMedia ? ' · Photobooth' : ''}
                        </dd>
                      </div>
                      <div>
                        <dt className="text-[10.5px] uppercase tracking-wider text-white/50 font-semibold">
                          {language === 'id' ? 'Ukuran' : 'Size'}
                        </dt>
                        <dd className="mt-0.5 font-mono text-white">{sizeLabel || '—'}</dd>
                      </div>
                    </div>
                    <div>
                      <dt className="text-[10.5px] uppercase tracking-wider text-white/50 font-semibold">
                        {language === 'id' ? 'Link Langsung File Ini' : 'Direct File URL'}
                      </dt>
                      <dd className="mt-1.5 flex items-center gap-1.5">
                        <input
                          id="viewer-direct-file-url"
                          name="viewerDirectFileUrl"
                          type="text"
                          readOnly
                          value={shareableFileUrl}
                          onFocus={(e) => e.currentTarget.select()}
                          className="flex-1 min-w-0 px-2.5 py-1.5 rounded-lg bg-[#0F1115] border border-white/15 text-[11px] font-mono text-white/90 focus:outline-none"
                        />
                        <button
                          type="button"
                          onClick={() => void handleCopyFileLink(selectedMedia)}
                          className="px-2.5 py-1.5 rounded-lg bg-white/12 hover:bg-white/20 text-white font-semibold shrink-0 cursor-pointer"
                        >
                          {isCurrentCopied ? <Check size={13} className="text-emerald-400" /> : <Link2 size={13} />}
                        </button>
                      </dd>
                    </div>
                  </dl>

                  <div className="pt-2 border-t border-white/10 flex flex-col gap-2">
                    <a
                      href={directDownloadHref}
                      target={selectedMedia.driveUrl ? '_blank' : undefined}
                      rel={selectedMedia.driveUrl ? 'noreferrer' : undefined}
                      onClick={() => trackSingleMediaDownload(selectedMedia, 'viewer-info-panel')}
                      className="w-full py-2 px-3 rounded-xl bg-white hover:bg-white/90 text-[#111317] font-bold flex items-center justify-center gap-1.5 transition-colors"
                    >
                      <Download size={14} />
                      <span>{language === 'id' ? 'Unduh File Resolusi Asli' : 'Download Full Resolution'}</span>
                    </a>
                    {selectedMedia.driveUrl && (
                      <a
                        href={selectedMedia.driveUrl}
                        target="_blank"
                        rel="noreferrer"
                        onClick={() => trackOpenInDrive(selectedMedia, 'viewer-info-panel')}
                        className="w-full py-2 px-3 rounded-xl bg-white/10 hover:bg-white/15 text-white font-semibold flex items-center justify-center gap-1.5 transition-colors"
                      >
                        <ExternalLink size={14} />
                        <span>{language === 'id' ? 'Buka di Google Drive' : 'Open in Google Drive'}</span>
                      </a>
                    )}
                  </div>
                </aside>
              )}
            </div>

            {/* Bottom Floating Google Drive Zoom + Counter Pill */}
            <footer className="shrink-0 px-3 pb-4 pt-2 flex flex-col items-center gap-2 z-20 bg-gradient-to-t from-black/80 via-black/30 to-transparent">
              {isCurrentCopied && (
                <div className="px-3.5 py-1.5 rounded-full bg-emerald-600/95 text-white text-[11.5px] font-semibold shadow-lg flex items-center gap-1.5">
                  <Check size={13} />
                  <span>{language === 'id' ? 'Link file disalin ke clipboard' : 'File link copied to clipboard'}</span>
                </div>
              )}

              {/* Presence Self-Tag Bar across ALL tabs (Photo & Video, even low-light shots without AI face box) */}
              <div className="inline-flex items-center gap-1.5 sm:gap-2 flex-wrap justify-center px-3 py-1.5 rounded-full bg-[#202226]/90 border border-white/15 shadow-lg backdrop-blur-md">
                <span className="text-[11px] sm:text-xs font-medium text-white/85 px-1">
                  {selectedMedia.type === 'VIDEO'
                    ? language === 'id'
                      ? 'Ada Anda di video ini?'
                      : 'Are you in this video?'
                    : language === 'id'
                    ? 'Ada Anda di foto ini?'
                    : 'Are you in this photo?'}
                </span>
                <button
                  type="button"
                  onClick={() => handleFeedback(selectedMedia.id, 'CONFIRMED')}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer ${
                    selectedMedia.userFeedback === 'CONFIRMED'
                      ? 'bg-emerald-600 text-white shadow-sm'
                      : 'bg-white/12 hover:bg-emerald-600/85 text-white'
                  }`}
                >
                  <Check size={12} />
                  <span>{language === 'id' ? 'Ya' : 'Yes'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => handleFeedback(selectedMedia.id, 'REJECTED')}
                  className={`px-2.5 py-1 rounded-full text-[11px] font-bold flex items-center gap-1 transition-colors cursor-pointer ${
                    selectedMedia.userFeedback === 'REJECTED'
                      ? 'bg-[#D12730] text-white shadow-sm'
                      : 'bg-white/12 hover:bg-[#D12730]/85 text-white'
                  }`}
                >
                  <X size={12} />
                  <span>{language === 'id' ? 'Tidak' : 'No'}</span>
                </button>
                {selectedMedia.userFeedback && (
                  <button
                    type="button"
                    onClick={() => handleClearFeedback(selectedMedia.id)}
                    className="text-[10.5px] text-white/65 hover:text-white underline px-1 cursor-pointer"
                  >
                    {language === 'id' ? 'Batal' : 'Undo'}
                  </button>
                )}
              </div>

              {selectedMedia.videoTimestamps && selectedMedia.videoTimestamps.length > 0 && (
                <div className="flex items-center gap-1.5 flex-wrap justify-center text-[11px]">
                  <span className="text-white/65">{t("Your moments in this video:")}</span>
                  {selectedMedia.videoTimestamps.map((ts) => (
                    <span key={ts} className="px-2 py-0.5 bg-white/12 rounded-full font-mono text-white">
                      {formatTimestamp(ts)}
                    </span>
                  ))}
                </div>
              )}

              {/* Iconic Google Drive Floating Translucent Bottom Pill */}
              <div className="inline-flex items-center gap-1 px-2 py-1 rounded-full bg-[#202226]/90 border border-white/15 shadow-xl backdrop-blur-md text-xs text-white/90">
                {selectedMedia.type === 'VIDEO' && (hasPrev || hasNext) && (
                  <button
                    type="button"
                    onClick={() => navigateLightbox(-1)}
                    disabled={!hasPrev}
                    aria-label={language === 'id' ? 'File sebelumnya' : 'Previous file'}
                    className="sm:hidden w-7 h-7 rounded-full hover:bg-white/15 disabled:opacity-30 flex items-center justify-center text-white transition-colors cursor-pointer disabled:cursor-default"
                  >
                    <ChevronLeft size={16} />
                  </button>
                )}
                {selectedMediaIndex >= 0 && (
                  <span className="px-2 sm:px-2.5 font-mono text-[11.5px] text-white/80">
                    {selectedMediaIndex + 1} / {totalInView}
                  </span>
                )}
                {selectedMedia.type === 'VIDEO' && (hasPrev || hasNext) && (
                  <button
                    type="button"
                    onClick={() => navigateLightbox(1)}
                    disabled={!hasNext}
                    aria-label={language === 'id' ? 'File berikutnya' : 'Next file'}
                    className="sm:hidden w-7 h-7 rounded-full hover:bg-white/15 disabled:opacity-30 flex items-center justify-center text-white transition-colors cursor-pointer disabled:cursor-default"
                  >
                    <ChevronRight size={16} />
                  </button>
                )}

                {selectedMedia.type !== 'VIDEO' ? (
                  <>
                    {selectedMediaIndex >= 0 && <span className="h-4 w-px bg-white/15" />}
                    <button
                      type="button"
                      onClick={() => applyViewerZoom(zoomLevel - 0.5, 'button')}
                      disabled={zoomLevel <= 1}
                      aria-label={language === 'id' ? 'Perkecil' : 'Zoom out'}
                      className="w-7 h-7 rounded-full hover:bg-white/15 disabled:opacity-35 flex items-center justify-center transition-colors cursor-pointer disabled:cursor-default"
                    >
                      <ZoomOut size={14} />
                    </button>
                    <button
                      type="button"
                      onClick={() => applyViewerZoom(1, 'button')}
                      title={language === 'id' ? 'Reset zoom ke 100%' : 'Reset zoom to 100%'}
                      className="px-2 py-0.5 rounded-full hover:bg-white/15 font-mono text-[11.5px] min-w-[46px] text-center cursor-pointer"
                    >
                      {Math.round(zoomLevel * 100)}%
                    </button>
                    <button
                      type="button"
                      onClick={() => applyViewerZoom(zoomLevel + 0.5, 'button')}
                      disabled={zoomLevel >= 3}
                      aria-label={language === 'id' ? 'Perbesar' : 'Zoom in'}
                      className="w-7 h-7 rounded-full hover:bg-white/15 disabled:opacity-35 flex items-center justify-center transition-colors cursor-pointer disabled:cursor-default"
                    >
                      <ZoomIn size={14} />
                    </button>
                  </>
                ) : (
                  <>
                    {(selectedMediaIndex >= 0 || hasPrev || hasNext) && <span className="h-4 w-px bg-white/15" />}
                    <a
                      href={directDownloadHref}
                      target={selectedMedia.driveUrl ? '_blank' : undefined}
                      rel={selectedMedia.driveUrl ? 'noreferrer' : undefined}
                      onClick={() => trackSingleMediaDownload(selectedMedia, 'viewer-bottom-pill')}
                      className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full hover:bg-white/15 text-[11.5px] font-medium text-white"
                    >
                      <Download size={13} />
                      <span>{language === 'id' ? 'Unduh Video HD' : 'Download Video HD'}</span>
                    </a>
                  </>
                )}
              </div>
            </footer>
          </div>
        );
      })()}

      {/* Desktop Rubber-Band Marquee Drag-Select Box */}
      {marqueeRect && (
        <div
          className="fixed z-40 pointer-events-none border border-[#1A73E8] bg-[#1A73E8]/15 rounded-[3px]"
          style={{
            left: marqueeRect.left,
            top: marqueeRect.top,
            width: marqueeRect.width,
            height: marqueeRect.height,
          }}
        />
      )}

      {/* Authentic Google Drive Context Menu (Desktop Floating Popover / Mobile Bottom Action Sheet on Hold or ⋮) */}
      {contextMenu && (() => {
        const cmMedia = contextMenu.media;
        const { fileName, folderPath, sizeLabel } = parseMediaDisplay(cmMedia);
        const isMultiSelected = selectedIds.length > 1 && selectedIds.includes(cmMedia.id);
        const isItemSelected = selectedIds.includes(cmMedia.id);
        const directDownloadHref = cmMedia.driveDownloadUrl || getMediaOriginalDownloadUrl(cmMedia.id, accessKey);
        const filePageHref = buildEventUrl({ file: cmMedia.id });

        const menuHeader = (
          <div
            className={`px-3.5 py-2.5 border-b border-[#2B2B2B]/10 dark:border-white/10 flex items-center gap-2.5 ${
              contextMenu.mode === 'popover' && !isMultiSelected ? 'sm:py-2' : ''
            }`}
          >
            <div className="w-9 h-9 rounded-lg overflow-hidden bg-[#F4F3EF] dark:bg-[#131314] border border-[#2B2B2B]/10 dark:border-white/10 shrink-0 pointer-events-none">
              <img
                src={`${API_BASE}${cmMedia.thumbnailUrl}`}
                alt={fileName}
                draggable={false}
                className="w-full h-full object-cover pointer-events-none"
              />
            </div>
            <div className="min-w-0 flex-1">
              <div className="font-semibold text-[#1F1F1F] dark:text-[#E3E3E3] truncate text-xs sm:text-[12.5px]">
                {isMultiSelected
                  ? language === 'id'
                    ? `${selectedIds.length} item dipilih`
                    : `${selectedIds.length} items selected`
                  : fileName}
              </div>
              <div className="text-[10.5px] text-[#5F6368] dark:text-[#9AA0A6] truncate">
                {isMultiSelected
                  ? language === 'id'
                    ? 'Aksi massal untuk pilihan Anda'
                    : 'Bulk actions for selection'
                  : [folderPath, sizeLabel].filter(Boolean).join(' · ') || (cmMedia.type === 'VIDEO' ? 'Video' : 'Foto')}
              </div>
            </div>
            {contextMenu.mode === 'sheet' && (
              <button
                type="button"
                aria-label={language === 'id' ? 'Tutup menu' : 'Close menu'}
                onClick={dismissBottomSheet}
                className="w-8 h-8 rounded-full hover:bg-black/10 dark:hover:bg-white/10 flex items-center justify-center text-[#5F6368] dark:text-[#9AA0A6] shrink-0"
              >
                <X size={16} />
              </button>
            )}
          </div>
        );

        const menuActions = (
          <div className="py-1.5 text-[13px] text-[#1F1F1F] dark:text-[#E3E3E3]">
            {!isMultiSelected && (
              <button
                type="button"
                onClick={() => {
                  setContextMenu(null);
                  openMediaViewer(cmMedia);
                }}
                className="w-full px-3.5 py-2.5 sm:py-2 hover:bg-[#F1F3F4] dark:hover:bg-white/10 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
              >
                <span className="flex items-center gap-3 font-medium">
                  <Eye size={16} className="text-[#444746] dark:text-[#C4C7C5] shrink-0" />
                  <span>{language === 'id' ? 'Pratinjau' : 'Preview'}</span>
                </span>
                <span className="hidden sm:inline font-mono text-[10.5px] text-[#5F6368] dark:text-[#9AA0A6]">Enter</span>
              </button>
            )}

            <button
              type="button"
              onClick={() => {
                toggleSelectMedia(cmMedia.id);
                setContextMenu(null);
              }}
              className="w-full px-3.5 py-2.5 sm:py-2 hover:bg-[#F1F3F4] dark:hover:bg-white/10 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3 font-medium">
                {isItemSelected ? (
                  <CheckSquare size={16} className="text-[#1A73E8] dark:text-[#8AB4F8] shrink-0" />
                ) : (
                  <Square size={16} className="text-[#444746] dark:text-[#C4C7C5] shrink-0" />
                )}
                <span>
                  {isItemSelected
                    ? language === 'id'
                      ? 'Batal pilih item ini'
                      : 'Deselect item'
                    : language === 'id'
                    ? 'Pilih item ini'
                    : 'Select item'}
                </span>
              </span>
            </button>

            <button
              type="button"
              onClick={() => {
                const allIds = activeLightboxList.map((item) => item.id);
                setSelectedIds(allIds);
                setContextMenu(null);
                showDriveToast(
                  language === 'id' ? `${allIds.length} item dipilih` : `${allIds.length} items selected`
                );
              }}
              className="w-full px-3.5 py-2.5 sm:py-2 hover:bg-[#F1F3F4] dark:hover:bg-white/10 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3 font-medium">
                <CheckCheck size={16} className="text-[#444746] dark:text-[#C4C7C5] shrink-0" />
                <span>{language === 'id' ? `Pilih semua (${activeLightboxList.length})` : `Select all (${activeLightboxList.length})`}</span>
              </span>
              <span className="hidden sm:inline font-mono text-[10.5px] text-[#5F6368] dark:text-[#9AA0A6]">Ctrl+A</span>
            </button>

            <div className="my-1 border-t border-[#2B2B2B]/10 dark:border-white/10" />

            {isMultiSelected ? (
              <button
                type="button"
                onClick={() => {
                  setContextMenu(null);
                  void handleDownloadZip();
                }}
                className="w-full px-3.5 py-2.5 sm:py-2 hover:bg-[#F1F3F4] dark:hover:bg-white/10 flex items-center gap-3 font-medium text-left transition-colors cursor-pointer"
              >
                <Archive size={16} className="text-[#174C48] dark:text-[#8BEBD3] shrink-0" />
                <span>
                  {language === 'id'
                    ? `Unduh ${selectedIds.length} item (ZIP)`
                    : `Download ${selectedIds.length} items (ZIP)`}
                </span>
              </button>
            ) : (
              <a
                href={directDownloadHref}
                target={cmMedia.driveUrl ? '_blank' : undefined}
                rel={cmMedia.driveUrl ? 'noreferrer' : undefined}
                onClick={() => {
                  trackSingleMediaDownload(cmMedia, 'context-menu');
                  setContextMenu(null);
                }}
                className="w-full px-3.5 py-2.5 sm:py-2 hover:bg-[#F1F3F4] dark:hover:bg-white/10 flex items-center gap-3 font-medium text-left transition-colors"
              >
                <Download size={16} className="text-[#174C48] dark:text-[#8BEBD3] shrink-0" />
                <span>{language === 'id' ? 'Unduh Resolusi Asli (HD)' : 'Download Full Resolution'}</span>
              </a>
            )}

            <button
              type="button"
              onClick={() => {
                setContextMenu(null);
                void handleCopySelectedLinks(isMultiSelected ? undefined : [cmMedia]);
              }}
              className="w-full px-3.5 py-2.5 sm:py-2 hover:bg-[#F1F3F4] dark:hover:bg-white/10 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
            >
              <span className="flex items-center gap-3 font-medium">
                <Link2 size={16} className="text-[#444746] dark:text-[#C4C7C5] shrink-0" />
                <span>
                  {isMultiSelected
                    ? language === 'id'
                      ? `Salin ${selectedIds.length} link file`
                      : `Copy ${selectedIds.length} file links`
                    : language === 'id'
                    ? 'Salin link file'
                    : 'Copy file link'}
                </span>
              </span>
              <span className="hidden sm:inline font-mono text-[10.5px] text-[#5F6368] dark:text-[#9AA0A6]">Ctrl+C</span>
            </button>

            {!isMultiSelected && (
              <a
                href={filePageHref}
                target="_blank"
                rel="noreferrer"
                onClick={() => setContextMenu(null)}
                className="w-full px-3.5 py-2.5 sm:py-2 hover:bg-[#F1F3F4] dark:hover:bg-white/10 flex items-center gap-3 font-medium text-left transition-colors"
              >
                <ArrowUpRight size={16} className="text-[#444746] dark:text-[#C4C7C5] shrink-0" />
                <span>{language === 'id' ? 'Buka di tab baru' : 'Open in new tab'}</span>
              </a>
            )}

            {!isMultiSelected && cmMedia.driveUrl && (
              <a
                href={cmMedia.driveUrl}
                target="_blank"
                rel="noreferrer"
                onClick={() => {
                  trackOpenInDrive(cmMedia, 'context-menu');
                  setContextMenu(null);
                }}
                className="w-full px-3.5 py-2.5 sm:py-2 hover:bg-[#F1F3F4] dark:hover:bg-white/10 flex items-center gap-3 font-medium text-left transition-colors"
              >
                <ExternalLink size={16} className="text-[#425D9A] dark:text-[#8AB4F8] shrink-0" />
                <span>{language === 'id' ? 'Buka di Google Drive' : 'Open in Google Drive'}</span>
              </a>
            )}

            <button
              type="button"
              onClick={() => {
                setContextMenu(null);
                if (isMultiSelected) {
                  void handleFavoriteAllSelected();
                } else {
                  void handleToggleFavorite(cmMedia);
                }
              }}
              className="w-full px-3.5 py-2.5 sm:py-2 hover:bg-[#F1F3F4] dark:hover:bg-white/10 flex items-center gap-3 font-medium text-left transition-colors cursor-pointer"
            >
              <Heart
                size={16}
                className={!isMultiSelected && cmMedia.isFavorited ? 'fill-rose-500 text-rose-500 shrink-0' : 'text-[#444746] dark:text-[#C4C7C5] shrink-0'}
              />
              <span>
                {isMultiSelected
                  ? language === 'id'
                    ? `Favoritkan ${selectedIds.length} item`
                    : `Favorite ${selectedIds.length} items`
                  : cmMedia.isFavorited
                  ? language === 'id'
                    ? 'Hapus dari favorit'
                    : 'Remove from favorites'
                  : language === 'id'
                  ? 'Tambah ke favorit'
                  : 'Add to favorites'}
              </span>
            </button>

            {!isMultiSelected && (
              <>
                <div className="my-1 border-t border-[#2B2B2B]/10 dark:border-white/10" />
                <button
                  type="button"
                  onClick={() => {
                    setContextMenu(null);
                    openMediaViewerWithInfo(cmMedia);
                  }}
                  className="w-full px-3.5 py-2.5 sm:py-2 hover:bg-[#F1F3F4] dark:hover:bg-white/10 flex items-center justify-between gap-3 text-left transition-colors cursor-pointer"
                >
                  <span className="flex items-center gap-3 font-medium">
                    <Info size={16} className="text-[#444746] dark:text-[#C4C7C5] shrink-0" />
                    <span>{language === 'id' ? 'Detail & info file' : 'File details'}</span>
                  </span>
                  <span className="hidden sm:inline font-mono text-[10.5px] text-[#5F6368] dark:text-[#9AA0A6]">I</span>
                </button>
              </>
            )}
          </div>
        );

        const backdropOpacity = Math.max(0.08, Math.min(0.5, 0.5 * (1 - Math.max(0, sheetDragY) / 340)));

        return contextMenu.mode === 'sheet' ? (
          <div
            className="fixed inset-0 z-50 flex items-end justify-center transition-colors"
            style={{ backgroundColor: `rgba(0, 0, 0, ${backdropOpacity.toFixed(3)})` }}
            onClick={dismissBottomSheet}
          >
            <div
              role="dialog"
              aria-modal="true"
              onClick={(e) => e.stopPropagation()}
              style={{
                transform: `translate3d(0, ${sheetDragY}px, 0)`,
              }}
              className={`w-full max-w-lg max-h-[86vh] flex flex-col bg-white dark:bg-[#1E1F22] rounded-t-3xl shadow-2xl border-t border-[#2B2B2B]/10 dark:border-white/15 overflow-hidden will-change-transform ${
                sheetDragging ? '' : 'transition-transform duration-200 ease-out'
              }`}
            >
              {/* Flexible Touch/Pointer Drag Handle + Header Zone */}
              <div
                onPointerDown={handleSheetHandlePointerDown}
                onPointerMove={handleSheetHandlePointerMove}
                onPointerUp={(e) => handleSheetDragRelease(e.clientY)}
                onPointerCancel={(e) => handleSheetDragRelease(e.clientY)}
                className="touch-none cursor-grab active:cursor-grabbing select-none shrink-0"
              >
                <div className="pt-2.5 pb-1.5 flex justify-center">
                  <div className="w-11 h-1.5 rounded-full bg-[#2B2B2B]/25 dark:bg-white/25" />
                </div>
                {menuHeader}
              </div>

              {/* Scrollable Sheet Actions (also supports pull-down to dismiss when scrolled to top!) */}
              <div
                ref={sheetScrollRef}
                onTouchStart={handleSheetBodyTouchStart}
                onTouchMove={handleSheetBodyTouchMove}
                onTouchEnd={handleSheetBodyTouchEnd}
                onTouchCancel={handleSheetBodyTouchEnd}
                className="overflow-y-auto overscroll-contain pb-6"
              >
                {menuActions}
              </div>
            </div>
          </div>
        ) : (
          <div
            className="fixed inset-0 z-50"
            onClick={() => setContextMenu(null)}
            onContextMenu={(e) => {
              e.preventDefault();
              setContextMenu(null);
            }}
          >
            <div
              role="menu"
              onClick={(e) => e.stopPropagation()}
              style={{ left: contextMenu.x, top: contextMenu.y }}
              className="fixed w-[252px] bg-white dark:bg-[#282A2E] rounded-xl border border-[#2B2B2B]/15 dark:border-white/15 shadow-[0_12px_36px_-8px_rgba(0,0,0,0.28)] overflow-hidden"
            >
              {menuHeader}
              {menuActions}
            </div>
          </div>
        );
      })()}

      {/* Brief Google Drive-Style Snackbar Toast (Ctrl+A, Copy Link, Layout Toggle) */}
      {(driveToast || (copiedFileId !== null && !isViewerOpen)) && (
        <div className="fixed bottom-16 sm:bottom-6 left-1/2 -translate-x-1/2 z-40 px-4 py-2 rounded-full bg-[#1F2125] text-white text-xs font-semibold shadow-2xl border border-white/12 flex items-center gap-2 pointer-events-none">
          <Check size={14} className="text-emerald-400 shrink-0" />
          <span className="whitespace-nowrap">
            {driveToast || (language === 'id' ? 'Link file disalin ke clipboard' : 'File link copied to clipboard')}
          </span>
        </div>
      )}

      {/* Compact Mobile Floating Selection Bar (when scrolled down on mobile) */}
      {selectedIds.length > 0 && !isViewerOpen && !contextMenu && (
        <div className="sm:hidden fixed bottom-3 inset-x-3 z-40 bg-[#1F2125] text-white px-3.5 py-2.5 rounded-2xl shadow-2xl flex items-center justify-between gap-2 text-xs border border-white/15">
          <div className="flex items-center gap-1.5 font-bold min-w-0">
            <button
              type="button"
              aria-label={t("Clear selection")}
              onClick={() => setSelectedIds([])}
              className="w-7 h-7 rounded-full hover:bg-white/12 flex items-center justify-center text-white/80 shrink-0"
            >
              <X size={15} />
            </button>
            <span className="truncate">{selectedIds.length} {language === 'id' ? 'dipilih' : 'selected'}</span>
          </div>

          <div className="flex items-center gap-1.5 shrink-0">
            <button
              type="button"
              onClick={() => void handleCopySelectedLinks()}
              aria-label={language === 'id' ? 'Salin link' : 'Copy link'}
              className="w-8 h-8 rounded-xl bg-white/12 hover:bg-white/20 text-white flex items-center justify-center"
            >
              <Link2 size={14} />
            </button>
            <button
              type="button"
              onClick={handleFavoriteAllSelected}
              aria-label={t("Favorite")}
              className="w-8 h-8 rounded-xl bg-white/12 hover:bg-white/20 text-white flex items-center justify-center"
            >
              <Heart size={14} className="fill-rose-500 text-rose-500" />
            </button>
            <button
              type="button"
              onClick={() => handleDownloadSelectedItems()}
              className="px-3 py-1.5 bg-[#FFD100] text-[#1E2D4D] rounded-xl font-bold flex items-center gap-1.5"
            >
              {selectedIds.length === 1 ? <Download size={13.5} /> : <Archive size={13.5} />}
              <span>{selectedIds.length === 1 ? 'HD' : 'ZIP'}</span>
            </button>
          </div>
        </div>
      )}

      {/* Background Export Progress Modal */}
      {exportModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#121C30]/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-[#1E1F22] rounded-2xl border border-[#2B2B2B]/10 dark:border-white/15 max-w-md w-full p-6 shadow-2xl relative text-[#2B2B2B] dark:text-[#E3E3E3]">
            <h3 className="font-display text-xl font-bold text-[#1E2D4D] dark:text-[#E3E3E3] mb-1">{t("Generating ZIP Archive")}</h3>
            <p className="text-xs text-[#5C6573] dark:text-[#9AA0A6] mb-5">
              {t("Packaging")} {exportJob?.totalItems || selectedIds.length} {t("photos without buffering full files in memory.")}
            </p>

            {exportError ? (
              <div className="p-3.5 bg-red-50 dark:bg-red-500/15 border border-red-200 dark:border-red-500/30 text-red-700 dark:text-red-300 text-xs rounded-xl mb-4">
                {exportError}
              </div>
            ) : exportJob?.status === 'READY' ? (
              <div className="text-center py-4 space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 dark:bg-emerald-500/15 text-emerald-600 dark:text-emerald-400 flex items-center justify-center mx-auto">
                  <Archive size={24} />
                </div>
                <div className="text-sm font-bold text-emerald-800 dark:text-emerald-300">{t("Your ZIP archive is ready!")}</div>
                <p className="text-xs text-[#5C6573] dark:text-[#9AA0A6]">{t("Download started automatically. You can also re-download below.")}</p>
                {exportJob.downloadUrl && (
                  <a
                    href={`${API_BASE}${exportJob.downloadUrl}${getAuthToken() ? `?token=${encodeURIComponent(getAuthToken()!)}` : ''}`}
                    download
                    className="inline-flex items-center gap-2 px-5 py-2.5 bg-[#425D9A] hover:bg-[#354C82] text-white rounded-xl text-xs font-semibold"
                  >
                    <Download size={14} />
                    <span>{t("Download ZIP")}</span>
                  </a>
                )}
              </div>
            ) : (
              <div className="space-y-4 py-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="flex items-center gap-2 text-[#5C6573] dark:text-[#9AA0A6] font-medium">
                    <Loader2 size={14} className="animate-spin text-[#425D9A] dark:text-[#8AB4F8]" />
                    <span>{t("Processing files…")}</span>
                  </span>
                  <span className="font-bold text-[#1E2D4D] dark:text-[#E3E3E3] font-mono">{exportJob?.progress || 0}%</span>
                </div>
                <div className="h-2 bg-[#F3EDE2] dark:bg-[#282A2E] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#425D9A] dark:bg-[#8AB4F8] transition-all duration-300 rounded-full"
                    style={{ width: `${exportJob?.progress || 5}%` }}
                  />
                </div>
                <div className="text-xs text-[#5C6573] dark:text-[#9AA0A6] font-mono text-center">
                  {exportJob?.processedItems || 0} / {exportJob?.totalItems || selectedIds.length} {t("files packaged")}
                </div>
              </div>
            )}

            <div className="pt-4 mt-4 border-t border-[#2B2B2B]/10 dark:border-white/10 flex items-center justify-between">
              {exportJob && exportJob.status === 'PROCESSING' ? (
                <button
                  type="button"
                  onClick={handleCancelExport}
                  className="px-3 py-1.5 text-[#D12730] dark:text-[#F28B82] hover:bg-red-50 dark:hover:bg-red-500/15 rounded-lg text-xs font-semibold cursor-pointer"
                >
                  {t("Cancel export")}
                </button>
              ) : <div />}
              <button
                type="button"
                onClick={() => {
                  setExportModalOpen(false);
                  setExportJob(null);
                  setExportError(null);
                }}
                className="px-4 py-2 bg-[#FAF7F0] dark:bg-[#282A2E] hover:bg-[#F3EDE2] dark:hover:bg-[#33363C] rounded-xl text-xs font-semibold text-[#2B2B2B] dark:text-[#E3E3E3] cursor-pointer"
              >
                {t("Close")}
              </button>
            </div>
          </div>
        </div>
      )}

      {showAuthModal && (
        <UserAuthModal
          isOpen={showAuthModal}
          onClose={() => setShowAuthModal(false)}
          currentUser={user}
          onUserSelected={(u) => {
            setUser(u);
            setShowAuthModal(false);
          }}
        />
      )}

      {showSelfieModal && user && (
        <SelfieModal
          isOpen={showSelfieModal}
          onClose={() => setShowSelfieModal(false)}
          user={user}
          requireProfile={personalStatus?.code === 'PROFILE_REQUIRED'}
          onSuccess={() => {
            const current = getAuthUser();
            if (current) setUser({ ...current });
            recordEventMetric(slug, 'SEARCH_ATTEMPT', accessKey);
            setShowSelfieModal(false);
          }}
        />
      )}
    </div>
  );
}

export default function EventDetailPage({ params }: PageProps) {
  const resolvedParams = use(params);
  return (
    <Suspense fallback={<StudioLoader variant="fullscreen" label="Memuat acara…" caption="PowerPlay 3.0 · CAM." />}>
      <EventDetailContent slug={resolvedParams.slug} />
    </Suspense>
  );
}
