'use client';
import { useLanguage } from '../../../components/LanguageProvider';

import { useEffect, useState, use, Suspense } from 'react';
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
} from 'lucide-react';
import Navbar from '../../../components/Navbar';
import StudioLoader from '../../../components/StudioLoader';
import UserAuthModal from '../../../components/UserAuthModal';
import SelfieModal from '../../../components/SelfieModal';
import {
  API_BASE,
  getMediaOriginalDownloadUrl,
  getEvent,
  getEventMedia,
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
  MediaItem,
  User,
  ExportJobItem,
  formatTimestamp,
} from '../../../lib/api';

interface PageProps {
  params: Promise<{ slug: string }>;
}

function EventDetailContent({ slug }: { slug: string }) {
  const {t,language} = useLanguage();
  const searchParams = useSearchParams();
  const accessKey = searchParams.get('accessKey') || undefined;
  const inviteToken = searchParams.get('invite') || undefined;
  const claimToken = searchParams.get('claim') || undefined;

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

  // Active tab: 'personal' | 'all'
  const [activeTab, setActiveTab] = useState<'personal' | 'all'>('personal');

  // Personal media state
  const [personalMedia, setPersonalMedia] = useState<MediaItem[]>([]);
  const [personalLoading, setPersonalLoading] = useState(false);
  const [personalStatus, setPersonalStatus] = useState<{ locked?: boolean; consentRevoked?: boolean; code?: string; error?: string } | null>(null);
  const [sensitivity, setSensitivity] = useState(0.5);

  // All event media state
  const [allMedia, setAllMedia] = useState<MediaItem[]>([]);
  const [allMediaLoading, setAllMediaLoading] = useState(false);
  const [allMediaPage, setAllMediaPage] = useState(1);
  const [allMediaTotalPages, setAllMediaTotalPages] = useState(1);
  const [allMediaTotal, setAllMediaTotal] = useState(0);
  const [mediaTypeFilter, setMediaTypeFilter] = useState<'ALL' | 'PHOTO' | 'VIDEO'>('ALL');

  // Lightbox preview modal
  const [selectedMedia, setSelectedMedia] = useState<MediaItem | null>(null);

  // Share link feedback
  const [copied, setCopied] = useState(false);

  // Selection across pagination state
  const [selectedIds, setSelectedIds] = useState<number[]>([]);
  // Match feedback filter: 'all' | 'confirmed' | 'hide_rejected'
  const [feedbackFilter, setFeedbackFilter] = useState<'all' | 'confirmed' | 'hide_rejected'>('all');
  // Export job state
  const [exportJob, setExportJob] = useState<ExportJobItem | null>(null);
  const [exportModalOpen, setExportModalOpen] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [boothTemplate, setBoothTemplate] = useState<any | null>(null);

  const handleFeedback = async (mediaId: number, feedback: 'CONFIRMED' | 'REJECTED') => {
    // Optimistic UI update
    setPersonalMedia((prev) =>
      prev.map((item) => (item.id === mediaId ? { ...item, userFeedback: feedback } : item))
    );
    if (selectedMedia?.id === mediaId) {
      setSelectedMedia((prev) => (prev ? { ...prev, userFeedback: feedback } : null));
    }
    try {
      await submitMatchFeedback(mediaId, feedback);
    } catch (err: any) {
      console.error('Failed to submit match feedback:', err);
    }
  };

  const handleClearFeedback = async (mediaId: number) => {
    // Optimistic UI update
    setPersonalMedia((prev) =>
      prev.map((item) => (item.id === mediaId ? { ...item, userFeedback: null } : item))
    );
    if (selectedMedia?.id === mediaId) {
      setSelectedMedia((prev) => (prev ? { ...prev, userFeedback: null } : null));
    }
    try {
      await deleteMatchFeedback(mediaId);
    } catch (err: any) {
      console.error('Failed to clear match feedback:', err);
    }
  };

  const toggleSelectMedia = (id: number) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id]
    );
  };

  const selectAllVisible = () => {
    const visibleList = activeTab === 'personal' ? personalMedia : allMedia;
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
    setUser(getAuthUser());
    const onAuthChange = (e: any) => setUser(e.detail);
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

  // Fetch Personal Media if user has scanned face
  useEffect(() => {
    if (!event || !user || !user.hasScannedFace) {
      setPersonalMedia([]);
      setPersonalStatus(null);
      return;
    }
    setPersonalLoading(true);
    setPersonalStatus(null);
    recordEventMetric(event.slug, 'SEARCH_ATTEMPT', accessKey);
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
        setPersonalMedia(items);
        if (items.length > 0) {
          recordEventMetric(event.slug, 'SEARCH_MATCH', accessKey);
        }
      })
      .catch((err) => {
        console.error('Failed to load event personal media:', err);
        setPersonalStatus({ error: err.message || 'Gagal memuat galeri pribadi' });
      })
      .finally(() => setPersonalLoading(false));
  }, [event, user, sensitivity, accessKey]);

  // Fetch All Event Media when switching to 'all' tab or filter changes
  useEffect(() => {
    if (!event || activeTab !== 'all') return;
    setAllMediaLoading(true);
    const filter = mediaTypeFilter === 'ALL' ? undefined : mediaTypeFilter;
    getEventMedia(event.slug, allMediaPage, 36, filter, accessKey)
      .then((res: any) => {
        setAllMedia(res.items || []);
        setAllMediaTotalPages(res.totalPages || 1);
        setAllMediaTotal(res.total || res.items?.length || 0);
      })
      .catch((err) => console.error(err))
      .finally(() => setAllMediaLoading(false));
  }, [event, activeTab, mediaTypeFilter, allMediaPage, accessKey]);

  const handleCopyLink = async () => {
    if (typeof window === 'undefined') return;
    try { await navigator.clipboard.writeText(window.location.href); } catch { setCopied(false); return; }
    setCopied(true);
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
      <div className="min-h-screen bg-[#FAF7F0] text-[#2B2B2B] flex flex-col">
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
      <div className="min-h-screen bg-[#FAF7F0] text-[#2B2B2B] flex flex-col">
        <Navbar user={user} onOpenAuth={() => setShowAuthModal(true)} onOpenSelfie={handleOpenBooth} />
        <main className="flex-1 max-w-xl w-full mx-auto px-4 sm:px-6 py-20 text-center">
          <div className="bg-white rounded-3xl border border-[#2B2B2B]/10 overflow-hidden shadow-[0_18px_40px_-22px_rgba(24,34,52,0.14)]">
            <div className="pp-palette-bar" aria-hidden="true" />
            <div className="p-8 sm:p-10">
              <div className="w-14 h-14 rounded-2xl bg-red-50 text-[#D12730] flex items-center justify-center mx-auto mb-5">
                <Lock size={24} />
              </div>
              <h1 className="font-display text-2xl sm:text-3xl font-extrabold mb-3 text-[#1E2D4D] tracking-tight">
                {isPrivateDenied ? (language === 'id' ? 'Acara Khusus Undangan' : 'Private Event') : t("Event not found")}
              </h1>
              <p className="text-sm text-[#5C6573] mb-7 leading-relaxed">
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
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-white border border-[#2B2B2B]/14 text-[#2B2B2B] hover:bg-[#FAF7F0] rounded-xl text-sm font-semibold transition-colors"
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
    <div className="min-h-screen bg-[#FAF7F0] text-[#2B2B2B] flex flex-col font-sans">
      <Navbar user={user} onOpenAuth={() => setShowAuthModal(true)} onOpenSelfie={handleOpenBooth} />

      {/* Clean Subtle Breadcrumb */}
      <div className="border-b border-[#2B2B2B]/8 bg-white/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex items-center gap-2 text-xs text-[#5C6573] overflow-x-auto">
          <Link href="/" className="hover:text-[#425D9A] font-medium transition-colors whitespace-nowrap">{t("Home")}</Link>
          <ChevronRight size={13} className="text-[#5C6573]/50 shrink-0" />
          <Link href="/events" className="hover:text-[#425D9A] font-medium transition-colors whitespace-nowrap">{t("Events")}</Link>
          <ChevronRight size={13} className="text-[#5C6573]/50 shrink-0" />
          <span className="text-[#1E2D4D] font-semibold truncate">{event.title}</span>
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

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-6 sm:py-8 space-y-6 pb-20">
        {/* Clean Modern Event Hero Card */}
        <section className="bg-white rounded-3xl border border-[#2B2B2B]/10 shadow-[0_14px_34px_-20px_rgba(24,34,52,0.12)] overflow-hidden relative">
          <div className="pp-palette-bar" aria-hidden="true" />
          <div className="p-6 sm:p-8 lg:p-9 relative">
            <img
              src="/event/bunga.png"
              alt=""
              aria-hidden="true"
              className="hidden lg:block absolute -bottom-4 -right-4 w-24 h-auto opacity-[0.14] pointer-events-none select-none"
            />

            <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-7">
              <div className="flex-1 min-w-0 space-y-4">
                {/* Category & Collection Badges */}
                <div className="flex flex-wrap items-center gap-2">
                  <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#425D9A]/10 text-[#425D9A] rounded-full text-[11px] font-bold uppercase tracking-[0.08em]">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#D12730]" aria-hidden="true" />
                    <span>{language === 'id' ? 'Dokumentasi Resmi Acara' : 'Official Event Coverage'}</span>
                  </span>
                  {event.collection && (
                    <Link
                      href={`/collections/${event.collection.slug}`}
                      className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#FAF7F0] border border-[#2B2B2B]/10 text-[#2B2B2B] hover:border-[#425D9A]/35 rounded-full text-[11px] font-semibold transition-colors"
                    >
                      <Layers size={12} className="text-[#425D9A]" />
                      <span>{event.collection.title}</span>
                    </Link>
                  )}
                </div>

                <div>
                  <h1 className="font-display text-2xl sm:text-3xl lg:text-4xl font-extrabold leading-tight tracking-tight text-[#1E2D4D]">
                    {event.title}
                  </h1>
                  {event.description && (
                    <p className="text-sm sm:text-[15px] text-[#5C6573] leading-relaxed mt-2 max-w-2xl">
                      {event.description}
                    </p>
                  )}
                </div>

                {/* Metadata + Inline Clean Metrics */}
                <div className="flex flex-wrap items-center gap-x-5 gap-y-2 text-xs text-[#5C6573] pt-1">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <Calendar size={14} className="text-[#D12730]" />
                    <span>{formatDate(event.date)}</span>
                  </span>
                  {event.location && (
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <MapPin size={14} className="text-[#425D9A]" />
                      <span>{event.location}</span>
                    </span>
                  )}
                  {event.organizer && (
                    <span className="inline-flex items-center gap-1.5 font-medium">
                      <UserCheck size={14} className="text-[#5B2C6F]" />
                      <span>{t("Organiser:")} <strong className="text-[#2B2B2B]">{event.organizer.name}</strong></span>
                    </span>
                  )}
                </div>

                {/* Sleek Flat Stat Strip (zero nested heavy shadows) */}
                <div className="grid grid-cols-3 max-w-md rounded-2xl bg-[#FAF7F0] border border-[#2B2B2B]/8 divide-x divide-[#2B2B2B]/8">
                  <div className="px-4 py-3">
                    <span className="text-[11px] font-medium text-[#5C6573] block">{t("Photos & videos")}</span>
                    <span className="font-display text-xl font-extrabold text-[#1E2D4D] tabular-nums">{event.mediaCount || 0}</span>
                  </div>
                  <div className="px-4 py-3">
                    <span className="text-[11px] font-medium text-[#5C6573] block">{t("Photos")}</span>
                    <span className="font-display text-xl font-extrabold text-[#1E2D4D] tabular-nums">{event.photosCount || 0}</span>
                  </div>
                  <div className="px-4 py-3">
                    <span className="text-[11px] font-medium text-[#5C6573] block">{t("Video clips")}</span>
                    <span className="font-display text-xl font-extrabold text-[#1E2D4D] tabular-nums">{event.videosCount || 0}</span>
                  </div>
                </div>

                {/* Calm Photobooth Privacy Note */}
                <div className="p-3.5 rounded-2xl bg-[#FAF7F0]/75 border border-[#2B2B2B]/8 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs">
                  <div className="flex items-start gap-2.5">
                    <div className="w-7 h-7 rounded-lg bg-[#425D9A]/12 text-[#425D9A] flex items-center justify-center shrink-0 mt-0.5">
                      <Lock size={14} />
                    </div>
                    <div className="space-y-0.5">
                      <span className="font-bold text-[#1E2D4D] block">
                        {language === 'id' ? 'Hasil Sesi Photobooth Bersifat Privat' : 'Photobooth Results Are Strictly Private'}
                      </span>
                      <span className="text-[#5C6573] leading-relaxed block">
                        {language === 'id'
                          ? 'Galeri ini memuat dokumentasi acara dari Tim Media. Foto bilik photobooth dibuka khusus lewat kode QR struk Anda.'
                          : 'This gallery shows event documentation from the media team. Booth sessions unlock privately via your QR receipt.'}
                      </span>
                    </div>
                  </div>
                  <Link
                    href="/c"
                    className="px-3 py-1.5 rounded-lg border border-[#2B2B2B]/12 bg-white hover:bg-[#FAF7F0] text-[#425D9A] font-semibold text-xs transition-colors flex items-center gap-1.5 shrink-0"
                  >
                    <Camera size={13} />
                    <span>{language === 'id' ? 'Klaim Struk QR' : 'Claim QR'}</span>
                  </Link>
                </div>
              </div>

              {/* Action CTA Column */}
              <div className="flex flex-col sm:flex-row lg:flex-col items-stretch gap-2.5 shrink-0 lg:w-64">
                <button
                  onClick={handleOpenBooth}
                  className="flex items-center justify-center gap-2 px-5 py-3.5 rounded-xl bg-[#D12730] hover:bg-[#B81F28] text-white text-sm font-bold transition-all shadow-[0_8px_18px_-8px_rgba(209,39,48,0.5)] cursor-pointer"
                >
                  <Sparkles size={16} />
                  <span>{language === 'id' ? 'Cari Foto Wajah Saya' : 'Find My Photos'}</span>
                </button>

                <button
                  onClick={handleCopyLink}
                  className="flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-[#2B2B2B]/14 bg-white hover:bg-[#FAF7F0] text-[#2B2B2B] text-sm font-semibold transition-colors cursor-pointer"
                >
                  {copied ? <Check size={15} className="text-emerald-600" /> : <Share2 size={15} className="text-[#425D9A]" />}
                  <span>{copied ? t("Link copied!") : t("Share event")}</span>
                </button>

                {(user?.role === 'ORGANIZER' || user?.role === 'ADMIN') && (
                  <Link
                    href={`/organizer?event=${event.slug}`}
                    className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#425D9A] hover:bg-[#354C82] text-white text-xs font-semibold transition-colors"
                  >
                    <UploadCloud size={15} />
                    <span>{t("Manage & upload photos")}</span>
                  </Link>
                )}
              </div>
            </div>
          </div>
        </section>

        {/* Clean Segmented Tabs + Filters Bar */}
        <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3">
          <div className="inline-flex items-center gap-1 p-1 bg-white rounded-2xl border border-[#2B2B2B]/10 shadow-2xs overflow-x-auto self-start max-w-full">
            <button
              onClick={() => setActiveTab('personal')}
              className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                activeTab === 'personal'
                  ? 'bg-[#425D9A] text-white shadow-xs'
                  : 'text-[#5C6573] hover:text-[#1E2D4D] hover:bg-[#FAF7F0]'
              }`}
            >
              <Sparkles size={14} />
              <span>{language === 'id' ? `Foto Wajah Saya (${personalMedia.length})` : `My Matched Photos (${personalMedia.length})`}</span>
            </button>

            <button
              onClick={() => setActiveTab('all')}
              className={`px-4 py-2.5 rounded-xl text-xs sm:text-sm font-semibold transition-all flex items-center gap-2 whitespace-nowrap cursor-pointer ${
                activeTab === 'all'
                  ? 'bg-[#425D9A] text-white shadow-xs'
                  : 'text-[#5C6573] hover:text-[#1E2D4D] hover:bg-[#FAF7F0]'
              }`}
            >
              <Camera size={14} />
              <span>{language === 'id' ? `Semua Foto Acara (${event.mediaCount || 0})` : `All Event Media (${event.mediaCount || 0})`}</span>
            </button>
          </div>

          {/* Tab Specific Filters */}
          {activeTab === 'personal' && user?.hasScannedFace && (
            <div className="flex items-center gap-2.5 text-xs">
              <span className="inline-flex items-center gap-1.5 text-[#5C6573] font-medium">
                <SlidersHorizontal size={13} />
                <span>{t("Matching sensitivity:")}</span>
              </span>
              <div className="inline-flex bg-white rounded-xl border border-[#2B2B2B]/10 p-1 shadow-2xs">
                {[
                  { label: language === 'id' ? 'Tinggi' : 'Strict', val: 0.35 },
                  { label: t("Balanced"), val: 0.5 },
                  { label: t("Broader"), val: 0.65 },
                ].map((item) => (
                  <button
                    key={item.label}
                    onClick={() => setSensitivity(item.val)}
                    className={`px-3 py-1 text-xs font-semibold rounded-lg transition-colors cursor-pointer ${
                      sensitivity === item.val
                        ? 'bg-[#1E2D4D] text-white'
                        : 'text-[#5C6573] hover:text-[#1E2D4D]'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'all' && (
            <div className="inline-flex items-center gap-1 bg-white p-1 rounded-xl border border-[#2B2B2B]/10 shadow-2xs self-start">
              {(['ALL', 'PHOTO', 'VIDEO'] as const).map((mediaType) => (
                <button
                  key={mediaType}
                  onClick={() => setMediaTypeFilter(mediaType)}
                  className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                    mediaTypeFilter === mediaType
                      ? 'bg-[#1E2D4D] text-white'
                      : 'text-[#5C6573] hover:text-[#1E2D4D]'
                  }`}
                >
                  {mediaType === 'ALL' ? (language === 'id' ? 'Semua' : 'All') : mediaType === 'PHOTO' ? (language === 'id' ? 'Foto' : 'Photos') : 'Video'}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* TAB 1: PERSONAL MEDIA (SEARCH BY FACE) */}
        {activeTab === 'personal' && (
          <div>
            {!user ? (
              <div className="bg-white rounded-3xl border border-[#2B2B2B]/10 p-8 sm:p-10 text-center max-w-2xl mx-auto shadow-[0_14px_34px_-20px_rgba(24,34,52,0.12)]">
                <div className="w-14 h-14 rounded-2xl bg-[#425D9A]/10 text-[#425D9A] flex items-center justify-center mx-auto mb-5">
                  <Lock size={24} />
                </div>
                <h2 className="font-display text-2xl font-extrabold mb-2 text-[#1E2D4D]">
                  {t("Find your moments at this event")}
                </h2>
                <p className="text-sm text-[#5C6573] leading-relaxed mb-7 max-w-md mx-auto">
                  {t("Sign in to connect your face and find the photos and videos you appear in at this event.")}
                </p>

                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-7 text-left">
                  {[
                    language === 'id' ? 'Masuk atau daftarkan akun Anda' : 'Sign in or create your account',
                    language === 'id' ? 'Ambil 1 foto selfie panduan' : 'Take 1 quick guide selfie',
                    language === 'id' ? 'Foto Anda langsung terkumpul otomatis' : 'Your matched photos appear instantly',
                  ].map((stepText, idx) => (
                    <div key={idx} className="p-3.5 rounded-2xl bg-[#FAF7F0] border border-[#2B2B2B]/6 flex items-start gap-2.5">
                      <span className="w-6 h-6 rounded-full bg-[#425D9A] text-white flex items-center justify-center text-xs font-bold shrink-0">
                        {idx + 1}
                      </span>
                      <span className="text-xs font-medium text-[#2B2B2B] leading-snug">{stepText}</span>
                    </div>
                  ))}
                </div>

                <button
                  onClick={() => setShowAuthModal(true)}
                  className="px-7 py-3 bg-[#425D9A] hover:bg-[#354C82] text-white rounded-xl text-sm font-semibold transition-colors shadow-xs cursor-pointer"
                >
                  {t("Sign in / Create account")}
                </button>
              </div>
            ) : !user.hasScannedFace ? (
              <div className="bg-white rounded-3xl border border-[#2B2B2B]/10 p-8 sm:p-10 text-center max-w-xl mx-auto shadow-[0_14px_34px_-20px_rgba(24,34,52,0.12)]">
                <div className="w-14 h-14 rounded-2xl bg-[#FFD100]/25 text-[#1E2D4D] flex items-center justify-center mx-auto mb-5">
                  <Camera size={26} />
                </div>
                <h2 className="font-display text-2xl font-extrabold mb-2 text-[#1E2D4D]">
                  {t("Find your photos with a selfie")}
                </h2>
                <p className="text-sm text-[#5C6573] leading-relaxed mb-7">
                  {language === 'id' ? (
                    <>
                      Halo <strong className="text-[#1E2D4D]">{user.name}</strong>, ambil foto selfie singkat atau unggah foto wajahmu untuk menemukan momen kamu di{' '}
                      <em className="not-italic font-semibold text-[#1E2D4D]">{event.title}</em>.
                    </>
                  ) : (
                    <>
                      Hello <strong className="text-[#1E2D4D]">{user.name}</strong>, capture a quick selfie or upload a face photo to find your moments at{' '}
                      <em className="not-italic font-semibold text-[#1E2D4D]">{event.title}</em>.
                    </>
                  )}
                </p>
                <button
                  onClick={handleOpenBooth}
                  className="px-7 py-3 bg-[#D12730] hover:bg-[#B81F28] text-white rounded-xl text-sm font-semibold transition-colors inline-flex items-center gap-2 shadow-xs cursor-pointer"
                >
                  <Camera size={16} />
                  <span>{language === 'id' ? 'Ambil Selfie / Unggah Foto Wajah' : 'Capture / Upload Face Photo'}</span>
                </button>
              </div>
            ) : personalStatus?.code === 'PROFILE_REQUIRED' ? (
              <div className="bg-white rounded-3xl border border-[#2B2B2B]/10 p-8 sm:p-10 text-center max-w-xl mx-auto shadow-[0_14px_34px_-20px_rgba(24,34,52,0.12)]">
                <div className="w-14 h-14 rounded-2xl bg-[#FFD100]/25 text-[#1E2D4D] flex items-center justify-center mx-auto mb-5">
                  <ShieldCheck size={26} />
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-extrabold mb-2 text-[#1E2D4D]">
                  {language === 'id' ? 'Lengkapi Data Diri Sebelum Mencari' : 'Profile Details Required'}
                </h2>
                <p className="text-sm text-[#5C6573] leading-relaxed mb-7 max-w-md mx-auto">
                  {language === 'id'
                    ? 'Untuk melindungi privasi dan ketertiban acara, lengkapi nama dan nomor WhatsApp Anda sebelum menjalankan pencarian wajah.'
                    : 'To protect privacy, please complete your name and WhatsApp number before searching faces.'}
                </p>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-2.5">
                  <button
                    onClick={handleOpenBooth}
                    className="w-full sm:w-auto px-6 py-3 bg-[#425D9A] hover:bg-[#354C82] text-white rounded-xl text-sm font-semibold transition-colors inline-flex items-center justify-center gap-2 cursor-pointer shadow-xs"
                  >
                    <Camera size={16} />
                    <span>{language === 'id' ? 'Lengkapi Data & Pindai Ulang' : 'Complete Details & Scan'}</span>
                  </button>
                  <button
                    onClick={() => setActiveTab('all')}
                    className="w-full sm:w-auto px-5 py-3 bg-white border border-[#2B2B2B]/14 hover:bg-[#FAF7F0] text-[#2B2B2B] rounded-xl text-sm font-semibold transition-colors cursor-pointer"
                  >
                    {language === 'id' ? 'Lihat Semua Foto Acara' : 'Browse All Photos'}
                  </button>
                </div>
              </div>
            ) : personalStatus?.consentRevoked ? (
              <div className="bg-white rounded-3xl border border-[#2B2B2B]/10 p-8 sm:p-10 text-center max-w-xl mx-auto shadow-[0_14px_34px_-20px_rgba(24,34,52,0.12)]">
                <div className="w-14 h-14 rounded-2xl bg-red-50 text-[#D12730] flex items-center justify-center mx-auto mb-5">
                  <Lock size={26} />
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-extrabold mb-2 text-[#1E2D4D]">
                  {language === 'id' ? 'Persetujuan Pencarian Wajah Dicabut' : 'Face Matching Consent Withdrawn'}
                </h2>
                <p className="text-sm text-[#5C6573] leading-relaxed mb-7 max-w-md mx-auto">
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
            ) : personalLoading ? (
              <StudioLoader variant="section" compact label={t("Finding your moments…")} />
            ) : personalMedia.length === 0 ? (
              <div className="bg-white rounded-3xl border border-[#2B2B2B]/10 p-8 sm:p-10 text-center max-w-xl mx-auto shadow-[0_14px_34px_-20px_rgba(24,34,52,0.12)]">
                <div className="w-14 h-14 rounded-2xl bg-[#FFD100]/25 text-[#1E2D4D] flex items-center justify-center mx-auto mb-4">
                  <Sparkles size={26} />
                </div>
                <h2 className="font-display text-xl sm:text-2xl font-extrabold mb-2 text-[#1E2D4D]">
                  {t("No matching photos yet")}
                </h2>
                <p className="text-sm text-[#5C6573] mb-5 leading-relaxed">
                  {t("We have not found a match among")} {event.mediaCount || 0} {t("items at this event. The photographer may still be uploading photos.")}
                </p>
                <p className="text-xs text-[#2B2B2B] mb-6 max-w-md mx-auto bg-[#FAF7F0] p-3.5 rounded-xl border border-[#2B2B2B]/8 leading-relaxed">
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
                    className="px-4 py-2.5 bg-white border border-[#2B2B2B]/14 hover:bg-[#FAF7F0] text-[#2B2B2B] rounded-xl text-xs font-semibold cursor-pointer"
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
                <div className="mb-4 text-xs text-[#5C6573] flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <span>
                      {t("Found")} <strong className="text-[#1E2D4D]">{personalMedia.length}</strong> {t("photos & videos matching your face")}
                    </span>
                    {personalMedia.length > 0 && (
                      <div className="inline-flex items-center gap-1 bg-white border border-[#2B2B2B]/10 rounded-xl p-1 text-xs">
                        <button
                          onClick={() => setFeedbackFilter('all')}
                          className={`px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                            feedbackFilter === 'all' ? 'bg-[#1E2D4D] text-white' : 'text-[#5C6573] hover:text-[#1E2D4D]'
                          }`}
                        >
                          {t("All Matches")}
                        </button>
                        <button
                          onClick={() => setFeedbackFilter('confirmed')}
                          className={`px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                            feedbackFilter === 'confirmed' ? 'bg-emerald-600 text-white' : 'text-[#5C6573] hover:text-[#1E2D4D]'
                          }`}
                        >
                          {t("Confirmed Only")}
                        </button>
                        <button
                          onClick={() => setFeedbackFilter('hide_rejected')}
                          className={`px-2.5 py-1 rounded-lg font-medium transition-colors cursor-pointer ${
                            feedbackFilter === 'hide_rejected' ? 'bg-[#425D9A] text-white' : 'text-[#5C6573] hover:text-[#1E2D4D]'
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
                      className="px-3.5 py-1.5 bg-white border border-[#2B2B2B]/12 hover:bg-[#FAF7F0] rounded-xl text-xs font-semibold text-[#1E2D4D] transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckSquare size={13} className="text-[#425D9A]" />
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
                              setSelectedMedia(m);
                            }
                          }}
                          onClick={() => setSelectedMedia(m)}
                          className={`group relative bg-white rounded-2xl overflow-hidden border cursor-pointer shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all aspect-square ${
                            isSelected ? 'ring-2 ring-[#425D9A] border-[#425D9A]' : 'border-[#2B2B2B]/10'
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

                          {(typeof m.similarityScore === 'number' || typeof m.confidenceScore === 'number') && (
                            <div
                              className="absolute bottom-2.5 left-2.5 px-2.5 py-1 bg-[#1E2D4D]/85 text-white text-[10px] font-semibold rounded-lg backdrop-blur-xs"
                              title={language === 'id' ? 'Tingkat kemiripan visual' : 'Visual similarity score'}
                            >
                              {language === 'id' ? `Mirip ${m.similarityScore ?? m.confidenceScore}%` : `${m.similarityScore ?? m.confidenceScore}% match`}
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

        {/* TAB 2: ALL EVENT MEDIA */}
        {activeTab === 'all' && (
          <div>
            {allMediaLoading ? (
              <StudioLoader variant="section" compact label={t("Loading the gallery…")} />
            ) : allMedia.length === 0 ? (
              <div className="bg-white rounded-3xl border border-[#2B2B2B]/10 p-10 text-center max-w-xl mx-auto shadow-[0_14px_34px_-20px_rgba(24,34,52,0.12)]">
                <div className="w-14 h-14 rounded-2xl bg-[#FAF7F0] text-[#425D9A] flex items-center justify-center mx-auto mb-4">
                  <Camera size={26} />
                </div>
                <h2 className="font-display text-xl font-extrabold mb-2 text-[#1E2D4D]">
                  {t("The memories are on their way")}
                </h2>
                <p className="text-sm text-[#5C6573]">
                  {t("The photographer has not uploaded photos or videos for this event yet.")}
                </p>
              </div>
            ) : (
              <div>
                <div className="mb-4 text-xs text-[#5C6573] flex items-center justify-between">
                  <span>
                    {t("Showing")} <strong className="text-[#1E2D4D]">{allMedia.length}</strong> {t("event items")}
                  </span>
                  {allMedia.length > 0 && (
                    <button
                      onClick={selectAllVisible}
                      className="px-3.5 py-1.5 bg-white border border-[#2B2B2B]/12 hover:bg-[#FAF7F0] rounded-xl text-xs font-semibold text-[#1E2D4D] transition-colors flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckSquare size={13} className="text-[#425D9A]" />
                      <span>{allMedia.every((m) => selectedIds.includes(m.id)) ? t("Deselect all") : t("Select all")}</span>
                    </button>
                  )}
                </div>

                <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-4 gap-4">
                  {allMedia.map((m) => {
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
                            setSelectedMedia(m);
                          }
                        }}
                        onClick={() => setSelectedMedia(m)}
                        className={`group relative bg-white rounded-2xl overflow-hidden border cursor-pointer shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all aspect-square ${
                          isSelected ? 'ring-2 ring-[#425D9A] border-[#425D9A]' : 'border-[#2B2B2B]/10'
                        }`}
                      >
                        <img
                          src={`${API_BASE}${m.thumbnailUrl}`}
                          alt="Event Photo"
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

                        {m.type === 'VIDEO' && (
                          <div className="absolute bottom-2.5 right-2.5 w-8 h-8 rounded-full bg-black/60 text-white flex items-center justify-center backdrop-blur-xs">
                            <Play size={13} fill="white" />
                          </div>
                        )}
                      </div>
                    );
                  })}
                </div>

                {allMediaTotalPages > 1 && (
                  <div className="mt-8 bg-white rounded-2xl border border-[#2B2B2B]/10 p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                    <span className="text-xs text-[#5C6573]">
                      {language === 'id'
                        ? `Halaman ${allMediaPage} dari ${allMediaTotalPages} (${allMediaTotal} item)`
                        : `Page ${allMediaPage} of ${allMediaTotalPages} (${allMediaTotal} items)`}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setAllMediaPage((p) => Math.max(1, p - 1))}
                        disabled={allMediaPage <= 1}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#2B2B2B]/12 text-xs font-semibold bg-white text-[#2B2B2B] hover:bg-[#FAF7F0] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      >
                        <ChevronLeft size={14} />
                        <span>{language === 'id' ? 'Sebelumnya' : 'Previous'}</span>
                      </button>

                      <div className="flex items-center gap-1">
                        {Array.from({ length: allMediaTotalPages }, (_, idx) => idx + 1)
                          .filter((pNum) => pNum === 1 || pNum === allMediaTotalPages || Math.abs(pNum - allMediaPage) <= 1)
                          .map((pNum) => (
                            <button
                              key={pNum}
                              type="button"
                              onClick={() => setAllMediaPage(pNum)}
                              className={`w-8 h-8 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                                pNum === allMediaPage
                                  ? 'bg-[#425D9A] text-white'
                                  : 'bg-white text-[#5C6573] hover:bg-[#FAF7F0] border border-[#2B2B2B]/10'
                              }`}
                            >
                              {pNum}
                            </button>
                          ))}
                      </div>

                      <button
                        type="button"
                        onClick={() => setAllMediaPage((p) => Math.min(allMediaTotalPages, p + 1))}
                        disabled={allMediaPage >= allMediaTotalPages}
                        className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#2B2B2B]/12 text-xs font-semibold bg-white text-[#2B2B2B] hover:bg-[#FAF7F0] disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                      >
                        <span>{language === 'id' ? 'Selanjutnya' : 'Next'}</span>
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </main>

      {/* Lightbox / Preview Modal */}
      {selectedMedia && (
        <div
          className="fixed inset-0 z-50 bg-[#121C30]/90 backdrop-blur-md flex items-center justify-center p-4 sm:p-6"
          onClick={() => setSelectedMedia(null)}
        >
          <div
            className="relative max-w-4xl w-full max-h-[90vh] bg-[#1A2744] rounded-2xl overflow-hidden border border-white/15 shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="px-4 py-3 border-b border-white/10 flex items-center justify-between text-white text-xs gap-3">
              <span className="flex items-center gap-2 font-medium flex-wrap">
                <span className="font-mono text-white/80">#{selectedMedia.id}</span>
                {(typeof selectedMedia.similarityScore === 'number' || typeof selectedMedia.confidenceScore === 'number') && (
                  <span className="px-2 py-0.5 bg-[#425D9A] rounded-md text-[11px] font-semibold">
                    {selectedMedia.similarityScore ?? selectedMedia.confidenceScore}%
                  </span>
                )}
                {selectedMedia.driveUrl && (
                  <span className="px-2 py-0.5 bg-emerald-600/90 text-white rounded-md text-[10px] font-mono font-bold inline-flex items-center gap-1">
                    <HardDrive size={11} />
                    <span>GOOGLE DRIVE HD</span>
                  </span>
                )}
              </span>
              <div className="flex items-center gap-2 flex-wrap">
                <button
                  onClick={() => handleToggleFavorite(selectedMedia)}
                  className="px-3 py-1.5 bg-white/10 hover:bg-white/20 rounded-lg flex items-center gap-1.5 transition-colors cursor-pointer"
                >
                  <Heart size={13} className={selectedMedia.isFavorited ? 'fill-rose-500 text-rose-500' : 'text-white'} />
                  <span>{selectedMedia.isFavorited ? t("Favorited") : t("Favorite")}</span>
                </button>
                {selectedMedia.driveUrl ? (
                  <>
                    <a
                      href={selectedMedia.driveUrl}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => recordEventMetric(slug, 'DOWNLOAD', accessKey)}
                      className="px-3 py-1.5 bg-[#FFD100] hover:bg-[#F2C600] text-[#1E2D4D] font-bold rounded-lg flex items-center gap-1.5 transition-colors"
                      title={language === 'id' ? 'Buka foto resolusi penuh di Google Drive' : 'Open full-resolution photo on Google Drive'}
                    >
                      <ExternalLink size={13} />
                      <span>{language === 'id' ? 'Full Size (Drive)' : 'Full Size (Drive)'}</span>
                    </a>
                    <a
                      href={selectedMedia.driveDownloadUrl || getMediaOriginalDownloadUrl(selectedMedia.id, accessKey)}
                      target="_blank"
                      rel="noreferrer"
                      onClick={() => recordEventMetric(slug, 'DOWNLOAD', accessKey)}
                      className="px-2.5 py-1.5 bg-white/10 hover:bg-white/20 text-white font-semibold rounded-lg flex items-center gap-1 transition-colors"
                      title={language === 'id' ? 'Unduh langsung file resolusi asli' : 'Direct download full-resolution file'}
                    >
                      <Download size={12} />
                      <span>{language === 'id' ? 'Unduh HD' : 'Download HD'}</span>
                    </a>
                  </>
                ) : (
                  <a
                    href={getMediaOriginalDownloadUrl(selectedMedia.id, accessKey)}
                    onClick={() => recordEventMetric(slug, 'DOWNLOAD', accessKey)}
                    className="px-3 py-1.5 bg-[#FFD100] hover:bg-[#F2C600] text-[#1E2D4D] font-bold rounded-lg flex items-center gap-1.5 transition-colors"
                    title={language === 'id' ? 'Unduh foto resolusi asli (Full Size)' : 'Download original full-resolution photo'}
                  >
                    <Download size={13} />
                    <span>{language === 'id' ? 'Unduh Full-Size' : 'Download Full-Size'}</span>
                  </a>
                )}
                <button
                  onClick={() => setSelectedMedia(null)}
                  aria-label="Close"
                  className="w-8 h-8 rounded-lg bg-white/10 hover:bg-white/20 text-white flex items-center justify-center cursor-pointer"
                >
                  <X size={15} />
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto flex items-center justify-center p-3 bg-black/45">
              {selectedMedia.type === 'VIDEO' ? (
                selectedMedia.driveFileId && selectedMedia.originalPrunedAt ? (
                  <iframe
                    src={`https://drive.google.com/file/d/${encodeURIComponent(selectedMedia.driveFileId)}/preview`}
                    title={`Video ${selectedMedia.id}`}
                    className="w-full h-[64vh] max-h-[72vh] rounded-xl border-0 bg-black"
                    allow="autoplay; fullscreen"
                    allowFullScreen
                  />
                ) : (
                  <video
                    src={`${API_BASE}${selectedMedia.previewUrl}`}
                    controls
                    autoPlay
                    className="max-h-[72vh] w-auto max-w-full rounded-xl"
                  />
                )
              ) : (
                <img
                  src={`${API_BASE}${selectedMedia.previewUrl}`}
                  alt="Preview"
                  className="max-h-[72vh] w-auto max-w-full object-contain rounded-xl"
                />
              )}
            </div>

            <div className="px-4 py-3 bg-[#152038] border-t border-white/10 text-white text-xs flex flex-wrap items-center justify-between gap-3">
              {activeTab === 'personal' ? (
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-white/75 font-medium">{language === 'id' ? 'Apakah ini Anda?' : 'Is this you?'}</span>
                  <button
                    type="button"
                    onClick={() => handleFeedback(selectedMedia.id, 'CONFIRMED')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                      selectedMedia.userFeedback === 'CONFIRMED'
                        ? 'bg-emerald-600 text-white'
                        : 'bg-white/10 hover:bg-white/20 text-white'
                    }`}
                  >
                    <Check size={12} />
                    <span>{language === 'id' ? 'Ini Saya' : 'Yes, That’s Me'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFeedback(selectedMedia.id, 'REJECTED')}
                    className={`px-3 py-1.5 rounded-lg text-xs font-semibold flex items-center gap-1 transition-colors cursor-pointer ${
                      selectedMedia.userFeedback === 'REJECTED'
                        ? 'bg-[#D12730] text-white'
                        : 'bg-white/10 hover:bg-white/20 text-white'
                    }`}
                  >
                    <X size={12} />
                    <span>{language === 'id' ? 'Bukan Saya' : 'Not Me'}</span>
                  </button>
                  {selectedMedia.userFeedback && (
                    <button
                      onClick={() => handleClearFeedback(selectedMedia.id)}
                      className="text-xs text-white/60 hover:text-white underline ml-1 cursor-pointer"
                    >
                      {t("Undo Feedback")}
                    </button>
                  )}
                </div>
              ) : <div />}

              {selectedMedia.videoTimestamps && selectedMedia.videoTimestamps.length > 0 && (
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-white/65">{t("Your moments in this video:")}</span>
                  {selectedMedia.videoTimestamps.map((ts) => (
                    <span key={ts} className="px-2 py-0.5 bg-white/10 rounded-md font-mono">
                      {formatTimestamp(ts)}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Floating Selection Bar */}
      {selectedIds.length > 0 && (
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-[#1E2D4D] text-white px-5 py-3 rounded-2xl shadow-2xl flex items-center gap-3 sm:gap-4 text-xs border border-white/15 backdrop-blur-md">
          <div className="flex items-center gap-1.5 font-bold">
            <CheckSquare size={15} className="text-[#FFD100]" />
            <span>{selectedIds.length} {t("selected")}</span>
          </div>

          <div className="h-4 w-px bg-white/20" />

          <button
            onClick={handleDownloadZip}
            className="px-3.5 py-1.5 bg-[#FFD100] hover:bg-[#F2C600] text-[#1E2D4D] rounded-xl font-bold flex items-center gap-1.5 transition-colors cursor-pointer"
          >
            <Archive size={14} />
            <span>{t("Download ZIP")}</span>
          </button>

          <button
            onClick={handleFavoriteAllSelected}
            className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-xl font-medium flex items-center gap-1.5 transition-colors cursor-pointer"
            title={t("Add selected to favorites")}
          >
            <Heart size={14} className="fill-rose-500 text-rose-500" />
            <span className="hidden sm:inline">{t("Favorite")}</span>
          </button>

          <button
            type="button"
            aria-label={t("Clear selection")}
            onClick={() => setSelectedIds([])}
            className="cam-icon-button !min-w-[32px] !min-h-[32px] w-8 h-8 text-white/70 hover:text-white transition-colors"
            title={t("Clear selection")}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Background Export Progress Modal */}
      {exportModalOpen && (
        <div className="fixed inset-0 z-50 bg-[#121C30]/70 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white rounded-2xl border border-[#2B2B2B]/10 max-w-md w-full p-6 shadow-2xl relative text-[#2B2B2B]">
            <h3 className="font-display text-xl font-bold text-[#1E2D4D] mb-1">{t("Generating ZIP Archive")}</h3>
            <p className="text-xs text-[#5C6573] mb-5">
              {t("Packaging")} {exportJob?.totalItems || selectedIds.length} {t("photos without buffering full files in memory.")}
            </p>

            {exportError ? (
              <div className="p-3.5 bg-red-50 border border-red-200 text-red-700 text-xs rounded-xl mb-4">
                {exportError}
              </div>
            ) : exportJob?.status === 'READY' ? (
              <div className="text-center py-4 space-y-3">
                <div className="w-12 h-12 rounded-2xl bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                  <Archive size={24} />
                </div>
                <div className="text-sm font-bold text-emerald-800">{t("Your ZIP archive is ready!")}</div>
                <p className="text-xs text-[#5C6573]">{t("Download started automatically. You can also re-download below.")}</p>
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
                  <span className="flex items-center gap-2 text-[#5C6573] font-medium">
                    <Loader2 size={14} className="animate-spin text-[#425D9A]" />
                    <span>{t("Processing files…")}</span>
                  </span>
                  <span className="font-bold text-[#1E2D4D] font-mono">{exportJob?.progress || 0}%</span>
                </div>
                <div className="h-2 bg-[#F3EDE2] rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#425D9A] transition-all duration-300 rounded-full"
                    style={{ width: `${exportJob?.progress || 5}%` }}
                  />
                </div>
                <div className="text-xs text-[#5C6573] font-mono text-center">
                  {exportJob?.processedItems || 0} / {exportJob?.totalItems || selectedIds.length} {t("files packaged")}
                </div>
              </div>
            )}

            <div className="pt-4 mt-4 border-t border-[#2B2B2B]/8 flex items-center justify-between">
              {exportJob && exportJob.status === 'PROCESSING' ? (
                <button
                  type="button"
                  onClick={handleCancelExport}
                  className="px-3 py-1.5 text-[#D12730] hover:bg-red-50 rounded-lg text-xs font-semibold cursor-pointer"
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
                className="px-4 py-2 bg-[#FAF7F0] hover:bg-[#F3EDE2] rounded-xl text-xs font-semibold text-[#2B2B2B] cursor-pointer"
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
