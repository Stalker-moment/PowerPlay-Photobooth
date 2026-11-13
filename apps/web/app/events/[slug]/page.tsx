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
} from 'lucide-react';
import Navbar from '../../../components/Navbar';
import UserAuthModal from '../../../components/UserAuthModal';
import CamBoothModal from '../../../components/CamBoothModal';
import {
  API_BASE,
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
      <main className="cam-page cam-existing-page min-h-screen bg-[#FFF5DC] text-[#233958]">
        <Navbar user={user} onOpenAuth={() => setShowAuthModal(true)} onOpenSelfie={handleOpenBooth} />
        <div className="max-w-6xl mx-auto px-6 py-24 text-center">
          <div className="w-12 h-12 border-4 border-[#233958] border-t-[#FFCF36] rounded-full animate-spin mx-auto mb-4" />
          <p className="text-sm font-mono uppercase tracking-wider text-[#233958] font-black">{t("Loading your event…")}</p>
        </div>
      </main>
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
      <main className="cam-page cam-existing-page min-h-screen bg-[#FFF5DC] text-[#233958]">
        <Navbar user={user} onOpenAuth={() => setShowAuthModal(true)} onOpenSelfie={handleOpenBooth} />
        <div className="max-w-xl mx-auto px-6 py-28 text-center">
          <div className="bg-[#FFFAF0] rounded-3xl border-2 sm:border-3 border-[#233958] p-8 sm:p-10 shadow-[8px_8px_0_#233958]">
            <div className="w-14 h-14 rounded-2xl bg-rose-100 border-2 border-rose-600 text-rose-600 flex items-center justify-center mx-auto mb-4 shadow-[2px_2px_0_#233958]">
              <Lock size={24} />
            </div>
            <h1 className="text-2xl sm:text-3xl font-black mb-3 text-[#233958]">
              {isPrivateDenied ? (language === 'id' ? 'Acara Khusus Undangan' : 'Private Event') : t("Event not found")}
            </h1>
            <p className="text-xs font-bold text-[#233958]/70 mb-6 leading-relaxed">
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
                  className="w-full sm:w-auto px-5 py-2.5 bg-[#FFCF36] text-[#233958] border-2 border-[#233958] rounded-xl font-mono text-xs font-black uppercase tracking-wider hover:bg-[#ffd95e] transition-all shadow-[2px_2px_0_#233958]"
                >
                  {t("Sign in to your account")}
                </button>
              )}
              <Link
                href="/events"
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 bg-[#FFFAF0] border-2 border-[#233958] text-[#233958] hover:bg-white rounded-xl font-mono text-xs font-black uppercase tracking-wider transition-all shadow-[2px_2px_0_#233958]"
              >
                <ArrowLeft size={14} /> {t("View all events")}
              </Link>
            </div>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="cam-page cam-existing-page min-h-screen bg-[#FFF5DC] text-[#233958] font-sans pb-24">
      <Navbar user={user} onOpenAuth={() => setShowAuthModal(true)} onOpenSelfie={handleOpenBooth} />

      {/* Breadcrumb Navigation */}
      <div className="border-b-2 border-[#233958] bg-[#FFF5DC]">
        <div className="max-w-7xl mx-auto px-6 py-3 flex items-center gap-2 text-xs font-mono text-[#233958]/70 overflow-x-auto">
          <Link href="/" className="hover:text-[#233958] font-bold transition-colors">{t("Home")}</Link>
          <ChevronRight size={13} className="text-[#233958]" />
          <Link href="/events" className="hover:text-[#233958] font-bold transition-colors">{t("Events")}</Link>
          <ChevronRight size={13} className="text-[#233958]" />
          <span className="text-[#233958] font-black truncate">{event.title}</span>
        </div>
      </div>

      {/* Invitation Acceptance Banner */}
      {inviteToken && (
        <div className="bg-[#FFCF36] border-b-2 border-[#233958] py-3.5 px-6">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2 text-[#233958] font-bold">
              <Mail className="w-4 h-4 text-[#233958] shrink-0" />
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
                className="px-4 py-2 bg-[#233958] hover:bg-[#1a2b40] disabled:bg-gray-400 text-[#FFCF36] border-2 border-[#233958] rounded-xl font-mono text-xs font-black uppercase tracking-wider transition-all shadow-[2px_2px_0_#233958] flex items-center gap-1.5 shrink-0"
              >
                <UserCheck size={13} />
                <span>{acceptingInvite ? t("Processing…") : t("Accept Invitation")}</span>
              </button>
            ) : (
              <button
                onClick={() => setShowAuthModal(true)}
                className="px-4 py-2 bg-[#233958] hover:bg-[#1a2b40] text-[#FFCF36] border-2 border-[#233958] rounded-xl font-mono text-xs font-black uppercase tracking-wider transition-all shadow-[2px_2px_0_#233958] shrink-0"
              >
                {t("Sign in with invited email")}
              </button>
            )}
          </div>
          {inviteFeedback && (
            <div className={`max-w-7xl mx-auto mt-2 text-xs font-mono font-bold ${inviteFeedback.error ? 'text-rose-700' : 'text-emerald-800'}`}>
              {inviteFeedback.message}
            </div>
          )}
        </div>
      )}

      {/* QR Session Claim Banner */}
      {claimToken && (
        <div className="bg-[#FFCF36] border-b-2 border-[#233958] py-3.5 px-6">
          <div className="max-w-7xl mx-auto flex flex-col sm:flex-row items-center justify-between gap-3 text-xs">
            <div className="flex items-center gap-2.5 text-[#233958]">
              <div className="w-8 h-8 rounded-lg bg-[#233958] text-[#FFCF36] flex items-center justify-center shrink-0 border border-[#233958]">
                <Sparkles size={16} />
              </div>
              <div>
                <p className="font-black text-[#233958] text-xs">
                  {language === 'id'
                    ? 'Foto Photobooth Terdeteksi dari QR Code!'
                    : 'Photobooth Session Detected from QR Code!'}
                </p>
                <p className="text-[11px] text-[#233958]/80 font-bold mt-0.5">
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
              {/* Direct download without account */}
              {claimResolved?.media?.previewUrl && (
                <a
                  href={`${API_BASE}${claimResolved.media.previewUrl}`}
                  download={`cam-booth-${claimToken.substring(0, 8)}.png`}
                  className="px-3 py-2 bg-white border-2 border-[#233958] hover:bg-[#FFFDF7] text-[#233958] rounded-xl font-mono text-xs font-black uppercase tracking-wider transition-all shadow-[2px_2px_0_#233958] flex items-center gap-1.5"
                >
                  <Download size={13} />
                  <span>{t("Direct Download")}</span>
                </a>
              )}

              {/* Claim to account */}
              {!claimResolved?.alreadyClaimed && (
                <button
                  onClick={handleClaimSession}
                  disabled={claiming || claimLoading}
                  className="px-4 py-2 bg-[#233958] hover:bg-[#1a2b40] disabled:bg-gray-400 text-[#FFCF36] border-2 border-[#233958] rounded-xl font-mono text-xs font-black uppercase tracking-wider transition-all shadow-[2px_2px_0_#233958] flex items-center gap-1.5"
                >
                  <ShieldCheck size={13} />
                  <span>{claiming ? t("Claiming…") : t("Claim to My Account")}</span>
                </button>
              )}
            </div>
          </div>

          {claimFeedback && (
            <div
              className={`max-w-7xl mx-auto mt-2 p-2.5 rounded-xl border-2 font-mono text-xs font-bold flex items-center justify-between ${
                claimFeedback.error ? 'bg-rose-50 border-rose-400 text-rose-800' : 'bg-emerald-50 border-emerald-400 text-emerald-800'
              }`}
            >
              <span>{claimFeedback.message}</span>
              <button onClick={() => setClaimFeedback(null)} className="underline ml-2">
                {t("Dismiss")}
              </button>
            </div>
          )}
        </div>
      )}

      {/* Event Header Hero Ticket */}
      <section className="bg-[#FFF5DC] pt-6 pb-8 px-4 sm:px-6">
        <div className="max-w-7xl mx-auto">
          <div className="bg-white rounded-3xl border-2 sm:border-3 border-[#233958] shadow-[6px_6px_0_#233958] p-6 sm:p-8 flex flex-col lg:flex-row lg:items-start lg:justify-between gap-8">
            <div className="flex-1 min-w-0">
              {/* Collection or Status Pill */}
              <div className="flex flex-wrap items-center gap-2 mb-3">
                <span className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#233958] border border-[#233958] text-[#FFCF36] rounded-full text-[11px] font-mono font-black uppercase tracking-wider shadow-2xs">
                  <span>✦ DOKUMENTASI RESMI ACARA (TIM MEDIA)</span>
                </span>
                {event.collection && (
                  <Link
                    href={`/collections/${event.collection.slug}`}
                    className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#FFF5DC] border border-[#233958] text-[#233958] hover:bg-[#FFCF36] rounded-full text-[11px] font-mono font-bold transition-colors"
                  >
                    <Layers size={13} />
                    <span>{t("Collection:")} {event.collection.title}</span>
                  </Link>
                )}
              </div>

              <h1 className="text-3xl md:text-4xl lg:text-5xl font-black leading-tight tracking-tight text-[#233958] mb-3">
                {event.title}
              </h1>

              {event.description && (
                <p className="text-sm sm:text-base text-[#233958]/80 font-medium leading-relaxed mb-5 max-w-2xl">
                  {event.description}
                </p>
              )}

              {/* Event Metadata (Date, Location, Organizer) */}
              <div className="flex flex-wrap items-center gap-y-2 gap-x-5 text-xs font-mono font-bold text-[#233958]/80 pt-2 border-t border-[#233958]/15">
                <div className="flex items-center gap-2">
                  <Calendar size={14} className="text-[#AD294F]" />
                  <span>{formatDate(event.date)}</span>
                </div>
                {event.location && (
                  <div className="flex items-center gap-2">
                    <MapPin size={14} className="text-[#AD294F]" />
                    <span>{event.location}</span>
                  </div>
                )}
                {event.organizer && (
                  <div className="flex items-center gap-2">
                    <UserCheck size={14} className="text-[#AD294F]" />
                    <span>{t("Organiser:")} <strong>{event.organizer.name}</strong></span>
                  </div>
                )}
              </div>

              {/* Quick Stats Strip */}
              <div className="mt-5 p-3.5 bg-[#FFF5DC] rounded-xl border-2 border-[#233958] inline-flex flex-wrap items-center gap-6 sm:gap-8 text-xs font-mono shadow-[2px_2px_0_#233958]">
                <div>
                  <span className="text-[#233958]/70 uppercase tracking-widest block text-[10px] font-bold">{t("Photos & videos")}</span>
                  <span className="text-lg font-black text-[#233958]">{event.mediaCount || 0}</span>
                </div>
                <div className="w-px h-7 bg-[#233958]/20 hidden sm:block" />
                <div>
                  <span className="text-[#233958]/70 uppercase tracking-widest block text-[10px] font-bold">{t("Photos")}</span>
                  <span className="text-lg font-black text-[#233958]">{event.photosCount || 0}</span>
                </div>
                <div className="w-px h-7 bg-[#233958]/20 hidden sm:block" />
                <div>
                  <span className="text-[#233958]/70 uppercase tracking-widest block text-[10px] font-bold">{t("Video clips")}</span>
                  <span className="text-lg font-black text-[#233958]">{event.videosCount || 0}</span>
                </div>
              </div>

              {/* Private Photobooth Separation Notice */}
              <div className="mt-4 p-3.5 rounded-2xl border-2 border-[#233958] bg-[#FFFDF7] flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 text-xs font-mono shadow-[2px_2px_0_#233958]">
                <div className="flex items-start gap-2.5">
                  <div className="w-7 h-7 rounded-lg bg-[#233958] text-[#FFCF36] flex items-center justify-center shrink-0 border border-[#233958] mt-0.5">
                    <Lock size={14} />
                  </div>
                  <div>
                    <span className="font-black text-[#233958] text-xs block">
                      {language === 'id' ? 'Hasil Sesi Photobooth Bersifat Privat' : 'Photobooth Results Are Strictly Private'}
                    </span>
                    <span className="text-[11px] text-[#233958]/80 font-bold block mt-0.5 leading-snug">
                      {language === 'id'
                        ? 'Galeri ini khusus untuk foto dokumentasi acara dari Tim Media. Sesi bilik photobooth disimpan secara privat dan hanya dapat dibuka oleh pemegang QR Code/struk atau Admin.'
                        : 'This gallery showcases media documentation photos. Photobooth sessions are private and only accessible to QR Code bearer or Admin.'}
                    </span>
                  </div>
                </div>
                <Link
                  href="/photobooth"
                  className="px-3 py-1.5 rounded-lg border-2 border-[#233958] bg-[#FFCF36] hover:bg-[#ffd95e] text-[#233958] font-black text-[11px] uppercase tracking-wider transition-all shadow-xs flex items-center gap-1 shrink-0"
                >
                  <Camera size={12} />
                  <span>{language === 'id' ? 'Buka Stand Booth' : 'Open Booth Stand'}</span>
                </Link>
              </div>
            </div>

            {/* Event Actions & CTA Column */}
            <div className="flex flex-col sm:flex-row lg:flex-col items-stretch gap-3 shrink-0 lg:w-64">
              <button
                onClick={handleOpenBooth}
                className="flex items-center justify-center gap-2.5 px-6 py-3.5 rounded-xl border-2 border-[#233958] bg-[#FFCF36] text-[#233958] hover:bg-[#ffd95e] text-xs font-mono font-black uppercase tracking-wider transition-all shadow-[4px_4px_0_#233958] active:translate-y-0.5 active:shadow-[2px_2px_0_#233958]"
              >
                <Sparkles size={18} />
                <span>{language === 'id' ? 'Cari Wajah di Foto Acara' : 'Find My Photos With AI'}</span>
              </button>

              <button
                onClick={handleCopyLink}
                className="flex items-center justify-center gap-2 px-5 py-3 rounded-xl border-2 border-[#233958] bg-white text-[#233958] hover:bg-[#FFFDF7] text-xs font-mono font-black uppercase tracking-wider transition-all shadow-[3px_3px_0_#233958]"
              >
                {copied ? <Check size={16} className="text-emerald-600" /> : <Share2 size={16} />}
                <span>{copied ? t("Link copied!") : t("Share event")}</span>
              </button>

              {user?.role === 'ORGANIZER' && (
                <Link
                  href={`/organizer?event=${event.slug}`}
                  className="flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl border-2 border-[#233958] bg-[#233958] text-[#FFCF36] text-xs font-mono font-black uppercase tracking-wider hover:bg-[#1a2b40] transition-all shadow-[3px_3px_0_#233958]"
                >
                  <UploadCloud size={15} />
                  <span>{t("Manage & upload photos")}</span>
                </Link>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* Main Content Area */}
      <div className="max-w-7xl mx-auto px-6 mt-4">
        {/* Navigation Tabs */}
        <div className="flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 pb-4 mb-6 border-b-2 border-[#233958]/20">
          <div className="flex items-center gap-2 p-1.5 bg-white rounded-2xl border-2 border-[#233958] shadow-[3px_3px_0_#233958] overflow-x-auto">
            <button
              onClick={() => setActiveTab('personal')}
              className={`px-5 py-2 rounded-xl text-xs font-mono uppercase tracking-wider transition-all flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'personal'
                  ? 'bg-[#233958] text-[#FFCF36] font-black border-2 border-[#233958] shadow-[2px_2px_0_#233958]'
                  : 'bg-transparent text-[#233958] font-bold hover:bg-[#FFCF36]/20'
              }`}
            >
              <Sparkles size={14} />
              <span>{language === 'id' ? `Foto Wajah Saya (${personalMedia.length})` : `My Matched Photos (${personalMedia.length})`}</span>
            </button>

            <button
              onClick={() => setActiveTab('all')}
              className={`px-5 py-2 rounded-xl text-xs font-mono uppercase tracking-wider transition-all flex items-center gap-2 whitespace-nowrap ${
                activeTab === 'all'
                  ? 'bg-[#233958] text-[#FFCF36] font-black border-2 border-[#233958] shadow-[2px_2px_0_#233958]'
                  : 'bg-transparent text-[#233958] font-bold hover:bg-[#FFCF36]/20'
              }`}
            >
              <Camera size={14} />
              <span>{language === 'id' ? `Dokumentasi Acara (Tim Media) (${event.mediaCount || 0})` : `Media Documentation (${event.mediaCount || 0})`}</span>
            </button>
          </div>

          {/* Tab Specific Filters */}
          {activeTab === 'personal' && user?.hasScannedFace && (
            <div className="hidden sm:flex items-center gap-3 text-xs font-mono">
              <SlidersHorizontal size={14} className="text-[#233958]/60" />
              <span className="text-[#233958]/80 font-bold">{t("Matching sensitivity:")}</span>
              <div className="flex bg-white rounded-xl border-2 border-[#233958] p-0.5 shadow-[2px_2px_0_#233958]">
                {[
                  { label: 'Tinggi', val: 0.35 },
                  { label: t("Balanced"), val: 0.5 },
                  { label: t("Broader"), val: 0.65 },
                ].map((item) => (
                  <button
                    key={item.label}
                    onClick={() => setSensitivity(item.val)}
                    className={`px-3 py-1 text-[11px] font-bold rounded-lg transition-colors ${
                      sensitivity === item.val
                        ? 'bg-[#233958] text-[#FFCF36]'
                        : 'text-[#233958] hover:bg-[#FFCF36]/20'
                    }`}
                  >
                    {item.label}
                  </button>
                ))}
              </div>
            </div>
          )}

          {activeTab === 'all' && (
            <div className="flex items-center gap-2 text-xs font-mono">
              {(['ALL', 'PHOTO', 'VIDEO'] as const).map((t) => (
                <button
                  key={t}
                  onClick={() => setMediaTypeFilter(t)}
                  className={`px-3.5 py-1.5 rounded-xl border-2 border-[#233958] font-black transition-all ${
                    mediaTypeFilter === t
                      ? 'bg-[#233958] text-[#FFCF36] shadow-[2px_2px_0_#233958]'
                      : 'bg-white text-[#233958] hover:bg-[#FFCF36]/20 shadow-xs'
                  }`}
                >
                  {t === 'ALL' ? 'Semua' : t === 'PHOTO' ? 'Foto' : 'Video'}
                </button>
              ))}
            </div>
          )}
        </div>

        {/* TAB 1: PERSONAL MEDIA (SEARCH BY FACE) */}
        {activeTab === 'personal' && (
          <div>
            {!user ? (
              // Unauthenticated VIP Face Match Card
              <div className="bg-white rounded-3xl border-2 sm:border-3 border-[#233958] p-8 md:p-10 text-center max-w-2xl mx-auto shadow-[6px_6px_0_#233958]">
                <div className="w-16 h-16 rounded-2xl bg-[#FFCF36] border-2 border-[#233958] text-[#233958] flex items-center justify-center mx-auto mb-4 shadow-[3px_3px_0_#233958]">
                  <Lock size={28} />
                </div>
                <h3 className="text-2xl font-black mb-2 text-[#233958]">{t("Find your moments at this event")}</h3>
                <p className="text-xs font-bold text-[#233958]/70 leading-relaxed mb-6 font-sans max-w-md mx-auto">
                  {t("Sign in to connect your face and find the photos and videos you appear in at this event.")}
                </p>

                {/* 3 Step Visual Guide */}
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 mb-6 text-left">
                  <div className="p-3 rounded-xl bg-[#FFF5DC] border border-[#233958]/20 flex items-start gap-2.5">
                    <span className="w-6 h-6 rounded-full bg-[#233958] text-[#FFCF36] flex items-center justify-center font-mono text-xs font-black shrink-0">1</span>
                    <span className="text-[11px] font-bold text-[#233958] leading-snug">Masuk atau daftarkan akun Anda</span>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FFF5DC] border border-[#233958]/20 flex items-start gap-2.5">
                    <span className="w-6 h-6 rounded-full bg-[#233958] text-[#FFCF36] flex items-center justify-center font-mono text-xs font-black shrink-0">2</span>
                    <span className="text-[11px] font-bold text-[#233958] leading-snug">Ambil 1 foto selfie panduan</span>
                  </div>
                  <div className="p-3 rounded-xl bg-[#FFF5DC] border border-[#233958]/20 flex items-start gap-2.5">
                    <span className="w-6 h-6 rounded-full bg-[#233958] text-[#FFCF36] flex items-center justify-center font-mono text-xs font-black shrink-0">3</span>
                    <span className="text-[11px] font-bold text-[#233958] leading-snug">Foto Anda langsung terkumpul otomatis</span>
                  </div>
                </div>

                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    onClick={() => setShowAuthModal(true)}
                    className="w-full sm:w-auto px-8 py-3.5 bg-[#233958] text-[#FFCF36] border-2 border-[#233958] rounded-xl font-mono text-xs font-black uppercase tracking-wider hover:bg-[#1a2b40] transition-all shadow-[3px_3px_0_#233958]"
                  >
                    {t("Sign in / Create account")}
                  </button>
                </div>
              </div>
            ) : !user.hasScannedFace ? (
              // User logged in but hasn't scanned face yet
              <div className="bg-white rounded-3xl border-2 sm:border-3 border-[#233958] p-8 md:p-12 text-center max-w-2xl mx-auto shadow-[6px_6px_0_#233958]">
                <div className="w-16 h-16 rounded-2xl bg-[#FFCF36] border-2 border-[#233958] text-[#233958] flex items-center justify-center mx-auto mb-5 shadow-[3px_3px_0_#233958]">
                  <Camera size={28} />
                </div>
                <h3 className="text-2xl font-black mb-3 text-[#233958]">{t("Find your photos with a selfie")}</h3>
                <p className="text-xs font-bold text-[#233958]/70 leading-relaxed mb-6 font-sans">
                  {t("Hello")}{" "}<strong>{user.name}</strong>{t(", take a selfie or use the photo booth to find your moments at")}{" "}<em>{event.title}</em> {t("with face matching.")}</p>
                <button
                  onClick={handleOpenBooth}
                  className="px-8 py-3.5 bg-[#FFCF36] text-[#233958] border-2 border-[#233958] rounded-xl font-mono text-xs font-black uppercase tracking-wider hover:bg-[#ffd95e] transition-all shadow-[3px_3px_0_#233958] inline-flex items-center gap-2"
                >
                  <Camera size={16} />
                  <span>{t("Take a selfie")}</span>
                </button>
              </div>
            ) : personalStatus?.code === 'PROFILE_REQUIRED' ? (
              <div className="bg-white rounded-3xl border-2 sm:border-3 border-[#233958] p-8 md:p-12 text-center max-w-2xl mx-auto shadow-[6px_6px_0_#233958]">
                <div className="w-16 h-16 rounded-2xl bg-[#FFCF36] border-2 border-[#233958] text-[#233958] flex items-center justify-center mx-auto mb-5 shadow-[3px_3px_0_#233958]">
                  <ShieldCheck size={28} />
                </div>
                <h3 className="text-xl font-black mb-2 text-[#233958]">
                  {language === 'id' ? 'Lengkapi Data Diri Sebelum Mencari' : 'Profile Details Required'}
                </h3>
                <p className="text-xs font-bold text-[#233958]/70 leading-relaxed mb-6 font-sans max-w-md mx-auto">
                  {language === 'id'
                    ? 'Untuk melindungi privasi dan ketertiban acara, lengkapi nama dan nomor WhatsApp Anda sebelum menjalankan pencarian wajah.'
                    : 'To protect privacy, please complete your name and WhatsApp number before searching faces.'}
                </p>
                <button
                  onClick={handleOpenBooth}
                  className="px-6 py-3.5 bg-[#233958] hover:bg-[#1a2b40] text-[#FFCF36] border-2 border-[#233958] rounded-xl font-mono text-xs font-black uppercase tracking-wider transition-all inline-flex items-center gap-2 shadow-[3px_3px_0_#233958]"
                >
                  <Camera size={16} />
                  <span>{language === 'id' ? 'Lengkapi Data & Pindai Ulang' : 'Complete Details & Scan'}</span>
                </button>
              </div>
            ) : personalStatus?.consentRevoked ? (
              <div className="bg-white rounded-3xl border-2 sm:border-3 border-[#233958] p-8 md:p-12 text-center max-w-2xl mx-auto shadow-[6px_6px_0_#233958]">
                <div className="w-16 h-16 rounded-2xl bg-rose-100 border-2 border-rose-600 text-rose-600 flex items-center justify-center mx-auto mb-5 shadow-[3px_3px_0_#233958]">
                  <Lock size={28} />
                </div>
                <h3 className="text-xl font-black mb-2 text-[#233958]">
                  {language === 'id' ? 'Persetujuan Pencarian Wajah Dicabut' : 'Face Matching Consent Withdrawn'}
                </h3>
                <p className="text-xs font-bold text-[#233958]/70 leading-relaxed mb-6 font-sans max-w-md mx-auto">
                  {language === 'id'
                    ? 'Anda telah mencabut persetujuan biometrik di Pusat Privasi. Berikan persetujuan kembali jika ingin mencari foto dengan wajah Anda.'
                    : 'You have withdrawn face biometric consent. Please grant consent again in Privacy Centre to enable face search.'}
                </p>
                <Link
                  href="/privacy"
                  className="px-6 py-3.5 bg-[#233958] hover:bg-[#1a2b40] text-[#FFCF36] border-2 border-[#233958] rounded-xl font-mono text-xs font-black uppercase tracking-wider transition-all inline-flex items-center gap-2 shadow-[3px_3px_0_#233958]"
                >
                  <span>{language === 'id' ? 'Kunjungi Pusat Privasi' : 'Open Privacy Centre'}</span>
                </Link>
              </div>
            ) : personalLoading ? (
              <div className="text-center py-20">
                <div className="w-10 h-10 border-4 border-[#233958] border-t-[#FFCF36] rounded-full animate-spin mx-auto mb-3" />
                <p className="text-xs font-mono uppercase tracking-wider text-[#233958] font-black">{t("Finding your moments…")}</p>
              </div>
            ) : personalMedia.length === 0 ? (
              <div className="bg-white rounded-3xl border-2 sm:border-3 border-[#233958] p-10 text-center max-w-2xl mx-auto shadow-[6px_6px_0_#233958]">
                <Sparkles size={36} className="text-[#FFCF36] mx-auto mb-4" />
                <h3 className="text-xl font-black mb-2 text-[#233958]">{t("No matching photos yet")}</h3>
                <p className="text-xs font-bold text-[#233958]/70 mb-4 font-sans">
                  {t("We have not found a match among")}{" "}{event.mediaCount || 0} {t("items at this event. The photographer may still be uploading photos.")}
                </p>
                <p className="text-xs font-bold text-[#233958] mb-6 max-w-md mx-auto bg-[#FFF5DC] p-3 rounded-xl border-2 border-[#233958]/20">
                  💡 {language === 'id'
                    ? 'Tips: Pastikan wajah terlihat jelas tanpa masker/kacamata gelap, atau coba atur sensitivitas ke "Broader".'
                    : 'Tip: Ensure your face is clearly lit without heavy occlusion, or adjust matching sensitivity to "Broader".'}
                </p>
                <div className="flex flex-wrap items-center justify-center gap-3">
                  <button
                    onClick={handleOpenBooth}
                    className="px-4 py-2.5 bg-[#FFCF36] hover:bg-[#ffd95e] text-[#233958] border-2 border-[#233958] rounded-xl text-xs font-mono font-black inline-flex items-center gap-1.5 shadow-[2px_2px_0_#233958]"
                  >
                    <Camera size={14} />
                    <span>{language === 'id' ? 'Ambil Ulang Selfie' : 'Retake Selfie'}</span>
                  </button>
                  <button
                    onClick={() => setSensitivity(0.65)}
                    className="px-4 py-2.5 bg-white hover:bg-gray-50 text-[#233958] border-2 border-[#233958] rounded-xl text-xs font-mono font-bold shadow-[2px_2px_0_#233958]"
                  >
                    {t("Try broader matching")}
                  </button>
                  <button
                    onClick={() => setActiveTab('all')}
                    className="px-4 py-2.5 bg-[#233958] text-[#FFCF36] hover:bg-[#1a2b40] border-2 border-[#233958] rounded-xl text-xs font-mono font-black shadow-[2px_2px_0_#233958]"
                  >
                    {t("Browse all event photos")}
                  </button>
                </div>
              </div>
            ) : (
              // Matched media grid
              <div>
                <div className="mb-4 text-xs font-mono text-gray-600 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-3">
                    <span>{t("Found")}{" "}<strong>{personalMedia.length}</strong> {" "}{t("photos & videos matching your face")}</span>
                    {personalMedia.length > 0 && (
                      <div className="flex items-center gap-1 bg-white border border-[#223751]/15 rounded p-0.5 text-[11px]">
                        <button
                          onClick={() => setFeedbackFilter('all')}
                          className={`px-2 py-0.5 rounded transition-colors ${
                            feedbackFilter === 'all' ? 'bg-[#223751] text-white font-bold' : 'text-gray-600 hover:text-black'
                          }`}
                        >
                          {t("All Matches")}
                        </button>
                        <button
                          onClick={() => setFeedbackFilter('confirmed')}
                          className={`px-2 py-0.5 rounded transition-colors ${
                            feedbackFilter === 'confirmed' ? 'bg-emerald-700 text-white font-bold' : 'text-gray-600 hover:text-black'
                          }`}
                        >
                          {t("Confirmed Only")}
                        </button>
                        <button
                          onClick={() => setFeedbackFilter('hide_rejected')}
                          className={`px-2 py-0.5 rounded transition-colors ${
                            feedbackFilter === 'hide_rejected' ? 'bg-[#5076AE] text-white font-bold' : 'text-gray-600 hover:text-black'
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
                      className="px-3 py-1 bg-white border border-[#223751]/20 hover:bg-gray-50 rounded text-xs font-mono text-[#223751] transition-colors flex items-center gap-1.5"
                    >
                      <CheckSquare size={13} className="text-[#5076AE]" />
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
                        role="button" tabIndex={0} aria-label={t('Open photo')}
                        onKeyDown={(event) => { if(event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedMedia(m); } }}
                        onClick={() => setSelectedMedia(m)}
                        className={`group relative bg-white rounded-xl overflow-hidden border-2 cursor-pointer shadow-[2px_2px_0_#233958] hover:shadow-[4px_4px_0_#233958] transition-all aspect-square ${
                          isSelected ? 'ring-3 ring-[#FFCF36] border-[#233958]' : 'border-[#233958]'
                        } ${m.userFeedback === 'REJECTED' ? 'opacity-60' : ''}`}
                      >
                        <img
                          src={`${API_BASE}${m.thumbnailUrl}`}
                          alt="Matched Moment"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          loading="lazy"
                        />

                        {/* Top Left: Multi-select Checkbox */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSelectMedia(m.id);
                          }}
                          className="absolute top-2 left-2 z-10 p-1.5 rounded bg-black/40 hover:bg-black/70 text-white backdrop-blur-xs transition-colors"
                          title={isSelected ? t("Deselect") : t("Select")}
                        >
                          {isSelected ? (
                            <CheckSquare size={16} className="text-[#5076AE] bg-white rounded-xs" />
                          ) : (
                            <Square size={16} className="text-white opacity-90" />
                          )}
                        </button>

                        {/* Top Left Next to Checkbox: Feedback Badge */}
                        {m.userFeedback === 'CONFIRMED' && (
                          <div className="absolute top-2 left-10 z-10 px-1.5 py-0.5 rounded bg-emerald-700/95 text-white text-[9px] font-mono flex items-center gap-1 backdrop-blur-xs shadow-xs">
                            <Check size={10} className="stroke-[3]" />
                            <span>{t("Confirmed Match")}</span>
                          </div>
                        )}
                        {m.userFeedback === 'REJECTED' && (
                          <div className="absolute top-2 left-10 z-10 px-1.5 py-0.5 rounded bg-rose-700/95 text-white text-[9px] font-mono flex items-center gap-1 backdrop-blur-xs shadow-xs">
                            <X size={10} className="stroke-[3]" />
                            <span>{t("Match Rejected")}</span>
                          </div>
                        )}

                        {/* Top Right: Favorite Button */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleFavorite(m);
                          }}
                          className="absolute top-2 right-2 z-10 p-1.5 rounded bg-black/40 hover:bg-black/70 text-white backdrop-blur-xs transition-colors"
                          title={m.isFavorited ? t("Remove from favorites") : t("Add to favorites")}
                        >
                          <Heart size={15} className={m.isFavorited ? 'fill-rose-500 text-rose-500' : 'text-white'} />
                        </button>

                        {/* Bottom Left: Similarity Score Pill */}
                        {(typeof m.similarityScore === 'number' || typeof m.confidenceScore === 'number') && (
                          <div
                            className="absolute bottom-2 left-2 px-2 py-0.5 bg-[#233958]/90 border border-white/20 text-white text-[10px] font-mono rounded backdrop-blur-xs shadow-xs flex items-center gap-1"
                            title={language === 'id' ? 'Tingkat kemiripan visual, bukan verifikasi identitas mutlak' : 'Visual similarity score, not identity verification'}
                          >
                            <span>{language === 'id' ? `Kemiripan ${m.similarityScore ?? m.confidenceScore}%` : `${m.similarityScore ?? m.confidenceScore}% similarity`}</span>
                          </div>
                        )}
                        {m.type === 'VIDEO' && (
                          <div className="absolute bottom-2 right-2 w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center">
                            <Play size={12} fill="white" />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100">
                          <span className="px-3 py-1 bg-white/95 text-[#223751] rounded text-xs font-mono uppercase tracking-wider shadow">
                            {t("View details")}</span>
                        </div>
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
              <div className="text-center py-20">
                <div className="w-10 h-10 border-4 border-[#5076AE] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                <p className="text-xs font-mono uppercase tracking-wider text-gray-500">{t("Loading the gallery…")}</p>
              </div>
            ) : allMedia.length === 0 ? (
              <div className="bg-white rounded-3xl border-2 sm:border-3 border-[#233958] p-12 text-center max-w-xl mx-auto shadow-[6px_6px_0_#233958]">
                <div className="w-16 h-16 rounded-2xl bg-[#FFCF36] border-2 border-[#233958] text-[#233958] flex items-center justify-center mx-auto mb-4 shadow-[3px_3px_0_#233958]">
                  <Camera size={28} />
                </div>
                <h3 className="text-xl font-black mb-2 text-[#233958]">{t("The memories are on their way")}</h3>
                <p className="text-xs font-bold text-[#233958]/70 font-sans">
                  {t("The photographer has not uploaded photos or videos for this event yet.")}</p>
              </div>
            ) : (
              <div>
                <div className="mb-4 text-xs font-mono text-gray-600 flex items-center justify-between">
                  <span>{t("Showing")}{" "}<strong>{allMedia.length}</strong> {" "}{t("event items")}</span>
                  {allMedia.length > 0 && (
                    <button
                      onClick={selectAllVisible}
                      className="px-3 py-1 bg-white border border-[#223751]/20 hover:bg-gray-50 rounded text-xs font-mono text-[#223751] transition-colors flex items-center gap-1.5"
                    >
                      <CheckSquare size={13} className="text-[#5076AE]" />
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
                        role="button" tabIndex={0} aria-label={t('Open photo')}
                        onKeyDown={(event) => { if(event.key === 'Enter' || event.key === ' ') { event.preventDefault(); setSelectedMedia(m); } }}
                        onClick={() => setSelectedMedia(m)}
                        className={`group relative bg-white rounded-xl overflow-hidden border-2 cursor-pointer shadow-[2px_2px_0_#233958] hover:shadow-[4px_4px_0_#233958] transition-all aspect-square ${
                          isSelected ? 'ring-3 ring-[#FFCF36] border-[#233958]' : 'border-[#233958]'
                        }`}
                      >
                        <img
                          src={`${API_BASE}${m.thumbnailUrl}`}
                          alt="Event Photo"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          loading="lazy"
                        />

                        {/* Top Left: Multi-select Checkbox */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            toggleSelectMedia(m.id);
                          }}
                          className="absolute top-2 left-2 z-10 p-1.5 rounded bg-black/40 hover:bg-black/70 text-white backdrop-blur-xs transition-colors"
                          title={isSelected ? t("Deselect") : t("Select")}
                        >
                          {isSelected ? (
                            <CheckSquare size={16} className="text-[#5076AE] bg-white rounded-xs" />
                          ) : (
                            <Square size={16} className="text-white opacity-90" />
                          )}
                        </button>

                        {/* Top Right: Favorite Button */}
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleToggleFavorite(m);
                          }}
                          className="absolute top-2 right-2 z-10 p-1.5 rounded bg-black/40 hover:bg-black/70 text-white backdrop-blur-xs transition-colors"
                          title={m.isFavorited ? t("Remove from favorites") : t("Add to favorites")}
                        >
                          <Heart size={15} className={m.isFavorited ? 'fill-rose-500 text-rose-500' : 'text-white'} />
                        </button>

                        {m.type === 'VIDEO' && (
                          <div className="absolute bottom-2 right-2 w-7 h-7 rounded-full bg-black/60 text-white flex items-center justify-center">
                            <Play size={12} fill="white" />
                          </div>
                        )}
                        <div className="absolute inset-0 bg-black/0 group-hover:bg-black/20 transition-colors flex items-center justify-center opacity-0 group-hover:opacity-100">
                          <span className="px-3 py-1 bg-white/95 text-[#223751] rounded text-xs font-mono uppercase tracking-wider shadow">
                            {t("View photo")}</span>
                        </div>
                      </div>
                    );
                  })}
                </div>

                {/* Server-Side Pagination Bar for Event Media */}
                {allMediaTotalPages > 1 && (
                  <div className="mt-10 pt-6 border-t border-[#223751]/10 flex flex-col sm:flex-row items-center justify-between gap-4">
                    <span className="text-xs font-mono text-gray-500">
                      {language === 'id'
                        ? `Menampilkan halaman ${allMediaPage} dari ${allMediaTotalPages} (${allMediaTotal} foto & video)`
                        : `Showing page ${allMediaPage} of ${allMediaTotalPages} (${allMediaTotal} photos & videos)`}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setAllMediaPage((p) => Math.max(1, p - 1))}
                        disabled={allMediaPage <= 1}
                        className="flex items-center gap-1 px-3 py-1.5 rounded border border-gray-300 text-xs font-mono uppercase bg-white text-[#223751] hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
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
                              className={`w-8 h-8 rounded text-xs font-mono font-bold transition-all ${
                                pNum === allMediaPage
                                  ? 'bg-[#223751] text-white shadow-sm'
                                  : 'bg-white text-gray-600 hover:bg-gray-100 border border-gray-200'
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
                        className="flex items-center gap-1 px-3 py-1.5 rounded border border-gray-300 text-xs font-mono uppercase bg-white text-[#223751] hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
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
      </div>

      {/* Lightbox / Preview Modal */}
      {selectedMedia && (
        <div
          className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4 sm:p-6"
          onClick={() => setSelectedMedia(null)}
        >
          <div
            className="relative max-w-4xl max-h-[90vh] bg-[#223751] rounded-lg overflow-hidden border border-white/20 shadow-2xl flex flex-col"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="p-3 border-b border-white/10 flex items-center justify-between text-white text-xs font-mono">
              <span className="flex items-center gap-2">
                <span>{t("Media #")}{selectedMedia.id}</span>
                {(typeof selectedMedia.similarityScore === 'number' || typeof selectedMedia.confidenceScore === 'number') && (
                  <span
                    className="px-2 py-0.5 bg-[#5076AE] rounded text-[10px] font-mono"
                    title={t("Visual similarity score, not identity verification")}
                  >
                    {selectedMedia.similarityScore ?? selectedMedia.confidenceScore}{t("% similarity")}
                  </span>
                )}
              </span>
              <div className="flex items-center gap-2 sm:gap-3 flex-wrap">
                {/* Feedback action buttons inside modal */}
                <div className="flex items-center gap-1 bg-black/40 px-2 py-1 rounded">
                  <button
                    onClick={() => handleFeedback(selectedMedia.id, 'CONFIRMED')}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono flex items-center gap-1 transition-colors ${
                      selectedMedia.userFeedback === 'CONFIRMED'
                        ? 'bg-emerald-600 text-white font-bold'
                        : 'bg-white/10 hover:bg-white/20 text-gray-200'
                    }`}
                    title={t("Confirm this photo is me")}
                  >
                    <Check size={11} />
                    <span>{t("This is me")}</span>
                  </button>
                  <button
                    onClick={() => handleFeedback(selectedMedia.id, 'REJECTED')}
                    className={`px-2 py-0.5 rounded text-[11px] font-mono flex items-center gap-1 transition-colors ${
                      selectedMedia.userFeedback === 'REJECTED'
                        ? 'bg-rose-700 text-white font-bold'
                        : 'bg-white/10 hover:bg-white/20 text-gray-200'
                    }`}
                    title={t("This photo is not me")}
                  >
                    <X size={11} />
                    <span>{t("Not me")}</span>
                  </button>
                  {selectedMedia.userFeedback && (
                    <button
                      onClick={() => handleClearFeedback(selectedMedia.id)}
                      className="text-[10px] text-gray-400 hover:text-white underline ml-1"
                    >
                      {t("Undo Feedback")}
                    </button>
                  )}
                </div>
                <button
                  onClick={() => handleToggleFavorite(selectedMedia)}
                  className="px-3 py-1 bg-white/10 hover:bg-white/20 rounded flex items-center gap-1.5 transition-colors"
                  title={selectedMedia.isFavorited ? t("Remove from favorites") : t("Add to favorites")}
                >
                  <Heart size={13} className={selectedMedia.isFavorited ? 'fill-rose-500 text-rose-500' : 'text-white'} />
                  <span>{selectedMedia.isFavorited ? t("Favorited") : t("Favorite")}</span>
                </button>
                <a
                  href={`${API_BASE}${selectedMedia.previewUrl}`}
                  download={`cam-moment-${selectedMedia.id}`}
                  target="_blank"
                  rel="noreferrer"
                  onClick={() => recordEventMetric(slug, 'DOWNLOAD', accessKey)}
                  className="px-3 py-1 bg-white/10 hover:bg-white/20 rounded flex items-center gap-1.5 transition-colors"
                >
                  <Download size={13} />
                  <span>{t("Download")}</span>
                </a>
                <button
                  onClick={() => setSelectedMedia(null)}
                  className="px-2 py-1 text-gray-400 hover:text-white text-sm"
                >
                  ✕
                </button>
              </div>
            </div>

            <div className="flex-1 overflow-auto flex items-center justify-center p-2 bg-black/50">
              {selectedMedia.type === 'VIDEO' ? (
                <video
                  src={`${API_BASE}${selectedMedia.previewUrl}`}
                  controls
                  autoPlay
                  className="max-h-[75vh] w-auto max-w-full rounded"
                />
              ) : (
                <img
                  src={`${API_BASE}${selectedMedia.previewUrl}`}
                  alt="Preview"
                  className="max-h-[75vh] w-auto max-w-full object-contain rounded"
                />
              )}
            </div>

            {/* Candidate Match Feedback & Video Timestamps Bar */}
            <div className="p-3 bg-[#192739] border-t border-white/10 text-white text-xs font-mono flex flex-wrap items-center justify-between gap-3">
              {activeTab === 'personal' ? (
                <div className="flex items-center gap-2">
                  <span className="text-gray-300 font-bold">{language === 'id' ? 'Apakah ini Anda?' : 'Is this you?'}</span>
                  <button
                    type="button"
                    onClick={() => handleFeedback(selectedMedia.id, 'CONFIRMED')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1 transition-all ${
                      selectedMedia.userFeedback === 'CONFIRMED'
                        ? 'bg-emerald-500 text-white shadow-xs'
                        : 'bg-white/10 hover:bg-white/20 text-white'
                    }`}
                  >
                    <Check size={12} className="stroke-[3]" />
                    <span>{language === 'id' ? 'Ini Saya' : 'Yes, That’s Me'}</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleFeedback(selectedMedia.id, 'REJECTED')}
                    className={`px-3 py-1 rounded-lg text-xs font-bold flex items-center gap-1 transition-all ${
                      selectedMedia.userFeedback === 'REJECTED'
                        ? 'bg-rose-500 text-white shadow-xs'
                        : 'bg-white/10 hover:bg-white/20 text-white'
                    }`}
                  >
                    <X size={12} className="stroke-[3]" />
                    <span>{language === 'id' ? 'Bukan Saya' : 'Not Me'}</span>
                  </button>
                </div>
              ) : <div />}

              {selectedMedia.videoTimestamps && selectedMedia.videoTimestamps.length > 0 && (
                <div className="flex items-center gap-2 flex-wrap">
                  <span className="text-gray-400">{t("Your moments in this video:")}</span>
                  {selectedMedia.videoTimestamps.map((ts) => (
                    <span key={ts} className="px-2 py-0.5 bg-white/10 rounded">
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
        <div className="fixed bottom-6 left-1/2 -translate-x-1/2 z-40 bg-[#223751] text-white px-5 py-3 rounded-full shadow-2xl flex items-center gap-3 sm:gap-4 text-xs font-mono border border-white/20 backdrop-blur-md animate-in fade-in slide-in-from-bottom-4 duration-200">
          <div className="flex items-center gap-1.5 font-bold">
            <CheckSquare size={16} className="text-[#5076AE]" />
            <span>{selectedIds.length} {t("selected")}</span>
          </div>

          <div className="h-4 w-px bg-white/20" />

          <button
            onClick={handleDownloadZip}
            className="px-3 py-1.5 bg-[#5076AE] hover:bg-[#3d5e8f] text-white rounded-full font-bold uppercase tracking-wider flex items-center gap-1.5 transition-all shadow-xs"
          >
            <Archive size={14} />
            <span>{t("Download ZIP")}</span>
          </button>

          <button
            onClick={handleFavoriteAllSelected}
            className="px-3 py-1.5 bg-white/10 hover:bg-white/20 text-white rounded-full flex items-center gap-1.5 transition-colors"
            title={t("Add selected to favorites")}
          >
            <Heart size={14} className="fill-rose-500 text-rose-500" />
            <span className="hidden sm:inline">{t("Favorite")}</span>
          </button>

          <button
            onClick={() => setSelectedIds([])}
            className="p-1 text-gray-400 hover:text-white transition-colors"
            title={t("Clear selection")}
          >
            <X size={16} />
          </button>
        </div>
      )}

      {/* Background Export Progress Modal */}
      {exportModalOpen && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#223751]/15 max-w-md w-full p-6 shadow-2xl relative text-[#223751]">
            <h3 className="text-xl font-serif font-light mb-1">{t("Generating ZIP Archive")}</h3>
            <p className="text-xs text-gray-500 mb-5 font-sans">
              {t("Packaging")} {exportJob?.totalItems || selectedIds.length} {t("photos without buffering full files in memory.")}
            </p>

            {exportError ? (
              <div className="p-3 bg-rose-50 border border-rose-200 text-rose-700 text-xs rounded mb-4 font-mono">
                {exportError}
              </div>
            ) : exportJob?.status === 'READY' ? (
              <div className="text-center py-4 space-y-3">
                <div className="w-12 h-12 rounded-full bg-emerald-50 text-emerald-600 flex items-center justify-center mx-auto">
                  <Archive size={24} />
                </div>
                <div className="text-sm font-bold text-emerald-800">{t("Your ZIP archive is ready!")}</div>
                <p className="text-xs text-gray-500">{t("Download started automatically. You can also re-download below.")}</p>
                {exportJob.downloadUrl && (
                  <a
                    href={`${API_BASE}${exportJob.downloadUrl}${getAuthToken() ? `?token=${encodeURIComponent(getAuthToken()!)}` : ''}`}
                    download
                    className="inline-flex items-center gap-2 px-5 py-2 bg-[#223751] hover:bg-[#5076AE] text-white rounded text-xs font-mono uppercase tracking-wider"
                  >
                    <Download size={14} />
                    <span>{t("Download ZIP")}</span>
                  </a>
                )}
              </div>
            ) : (
              <div className="space-y-4 py-2">
                <div className="flex items-center justify-between text-xs font-mono">
                  <span className="flex items-center gap-1.5 text-gray-600">
                    <Loader2 size={14} className="animate-spin text-[#5076AE]" />
                    <span>{t("Processing files…")}</span>
                  </span>
                  <span className="font-bold text-[#223751]">{exportJob?.progress || 0}%</span>
                </div>
                <div className="h-2 bg-gray-100 rounded-full overflow-hidden">
                  <div
                    className="h-full bg-[#5076AE] transition-all duration-300 rounded-full"
                    style={{ width: `${exportJob?.progress || 5}%` }}
                  />
                </div>
                <div className="text-[11px] text-gray-400 font-mono text-center">
                  {exportJob?.processedItems || 0} / {exportJob?.totalItems || selectedIds.length} {t("files packaged")}
                </div>
              </div>
            )}

            <div className="pt-4 mt-4 border-t border-gray-100 flex items-center justify-between">
              {exportJob && exportJob.status === 'PROCESSING' ? (
                <button
                  type="button"
                  onClick={handleCancelExport}
                  className="px-3 py-1.5 text-rose-600 hover:bg-rose-50 rounded text-xs font-mono"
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
                className="px-4 py-1.5 bg-gray-100 hover:bg-gray-200 rounded text-xs font-mono text-gray-700"
              >
                {t("Close")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Auth Modal */}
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

      {/* Photobooth / Selfie Modal */}
      {showSelfieModal && user && (
        <CamBoothModal
          isOpen={showSelfieModal}
          onClose={() => setShowSelfieModal(false)}
          user={user}
          initialStyle={boothTemplate?.style || 'signature'}
          initialLayout={boothTemplate?.layout || '4-cut'}
          initialCaption={boothTemplate?.customTitle || event?.title}
          overlayUrl={boothTemplate?.overlayUrl}
          logoUrl={boothTemplate?.logoUrl}
          eventPoseGuidance={boothTemplate?.poseGuidance}
          onSuccess={() => {
            const current = getAuthUser();
            if (current) setUser(current);
            recordEventMetric(slug, 'BOOTH_COMPLETE', accessKey);
            setShowSelfieModal(false);
          }}
        />
      )}
    </main>
  );
}

export default function EventDetailPage({ params }: PageProps) {
  const resolvedParams = use(params);
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-[#F3F7FC] flex items-center justify-center font-mono text-xs text-[#223751]/60">
        Loading CAM. Event…
      </div>
    }>
      <EventDetailContent slug={resolvedParams.slug} />
    </Suspense>
  );
}
