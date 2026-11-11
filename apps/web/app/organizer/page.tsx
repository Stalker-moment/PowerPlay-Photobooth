'use client';
import { useLanguage } from '../../components/LanguageProvider';

import { useEffect, useState, useRef, Suspense } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import {
  Calendar,
  MapPin,
  Plus,
  UploadCloud,
  Layers,
  Camera,
  Share2,
  Check,
  CheckCircle2,
  ArrowUpRight,
  ShieldCheck,
  Users,
  Image as ImageIcon,
  Sparkles,
  ExternalLink,
  ChevronRight,
  X,
  RefreshCw,
  Clock,
  AlertTriangle,
  AlertCircle,
  Mail,
  UserPlus,
  UserMinus,
  Key,
  Globe,
  Lock,
  Palette,
  QrCode,
  BarChart3,
  Download,
  Eye,
  FileSpreadsheet,
} from 'lucide-react';
import Navbar from '../../components/Navbar';
import UserAuthModal from '../../components/UserAuthModal';
import CamBoothModal from '../../components/CamBoothModal';
import {
  API_BASE,
  getEvents,
  getCollections,
  createEvent,
  createCollection,
  updateUserRole,
  getAuthUser,
  getAuthToken,
  EventItem,
  CollectionItem,
  User,
  uploadFileResumable,
  getEventQueue,
  retryEventFailedMedia,
  EventQueueResponse,
  createEventInvitation,
  listEventInvitations,
  revokeEventInvitation,
  listEventMembers,
  removeEventMember,
  EventInvitationItem,
  EventMemberItem,
  getEventBoothTemplate,
  updateEventBoothTemplate,
  resetEventBoothTemplate,
  generateSessionClaim,
  listEventClaims,
  revokeSessionClaim,
  SessionClaimItem,
  getEventAnalytics,
  EventAnalyticsResponse,
  getBoothLeads,
} from '../../lib/api';

export default function OrganizerDashboardPage() {
  const {t,language} = useLanguage();
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#F3F7FC] flex items-center justify-center font-mono text-xs">{t("Loading organiser studio…")}</div>}>
      <OrganizerDashboardContent />
    </Suspense>
  );
}

function OrganizerDashboardContent() {
  const {t,language} = useLanguage();
  const searchParams = useSearchParams();
  const preselectedEventSlug = searchParams.get('event');

  // User state
  const [user, setUser] = useState<User | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showSelfieModal, setShowSelfieModal] = useState(false);

  // Data
  const [events, setEvents] = useState<EventItem[]>([]);
  const [collections, setCollections] = useState<CollectionItem[]>([]);
  const [loading, setLoading] = useState(true);

  // Active view tab: 'events' | 'collections' | 'upload' | 'queue' | 'leads'
  const [activeTab, setActiveTab] = useState<'events' | 'collections' | 'upload' | 'queue' | 'leads'>(
    preselectedEventSlug ? 'upload' : 'events'
  );

  // Leads state
  const [selectedLeadsEventId, setSelectedLeadsEventId] = useState<string>('');
  const [leadsList, setLeadsList] = useState<any[]>([]);
  const [loadingLeads, setLoadingLeads] = useState(false);
  const [leadsError, setLeadsError] = useState<string | null>(null);

  const loadLeadsData = async (eventId: string) => {
    if (!eventId) return;
    setLoadingLeads(true);
    setLeadsError(null);
    try {
      const res = await getBoothLeads(eventId);
      setLeadsList(res.leads || []);
    } catch (err: any) {
      setLeadsError(err.message || 'Gagal memuat data leads.');
    } finally {
      setLoadingLeads(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'leads') {
      const targetId = selectedLeadsEventId || (events[0]?.id ?? '');
      if (targetId && targetId !== selectedLeadsEventId) {
        setSelectedLeadsEventId(targetId);
      }
      if (targetId) {
        loadLeadsData(targetId);
      }
    }
  }, [activeTab, selectedLeadsEventId, events]);

  // Queue state
  const [queueEventSlug, setQueueEventSlug] = useState<string>(preselectedEventSlug || '');
  const [eventQueue, setEventQueue] = useState<EventQueueResponse | null>(null);
  const [loadingQueue, setLoadingQueue] = useState(false);
  const [retryingQueue, setRetryingQueue] = useState(false);

  // Create Event Form state
  const [showNewEventModal, setShowNewEventModal] = useState(false);
  const [newEventTitle, setNewEventTitle] = useState('');
  const [newEventDesc, setNewEventDesc] = useState('');
  const [newEventLocation, setNewEventLocation] = useState('');
  const [newEventDate, setNewEventDate] = useState(new Date().toISOString().split('T')[0]);
  const [newEventCollectionId, setNewEventCollectionId] = useState('');
  const [newEventCover, setNewEventCover] = useState('');
  const [newEventAccessMode, setNewEventAccessMode] = useState<'PUBLIC' | 'UNLISTED' | 'INVITED_ONLY'>('PUBLIC');
  const [creatingEvent, setCreatingEvent] = useState(false);

  // Invitations modal state
  const [invitingEvent, setInvitingEvent] = useState<EventItem | null>(null);
  const [inviteEmail, setInviteEmail] = useState('');
  const [invitationsList, setInvitationsList] = useState<EventInvitationItem[]>([]);
  const [membersList, setMembersList] = useState<EventMemberItem[]>([]);
  const [sendingInvite, setSendingInvite] = useState(false);
  const [createdInviteLink, setCreatedInviteLink] = useState<string | null>(null);

  // Booth Template Modal State
  const [templateEvent, setTemplateEvent] = useState<EventItem | null>(null);
  const [loadingTemplate, setLoadingTemplate] = useState(false);
  const [savingTemplate, setSavingTemplate] = useState(false);
  const [templateForm, setTemplateForm] = useState({
    name: '',
    layout: '4-cut',
    style: 'signature',
    primaryColor: '#5076AE',
    backgroundColor: '#DDE9F8',
    textColor: '#304B70',
    borderColor: '#A7BEDC',
    overlayUrl: '',
    logoUrl: '',
    customTitle: '',
    customSubtitle: '',
    poseGuidanceText: 'Warm smile, Peace sign, Candid or silly, Heart hands',
  });
  const [templateMsg, setTemplateMsg] = useState<{ text: string; error?: boolean } | null>(null);

  // QR Claims Modal State
  const [claimsEvent, setClaimsEvent] = useState<EventItem | null>(null);
  const [claimsList, setClaimsList] = useState<SessionClaimItem[]>([]);
  const [loadingClaims, setLoadingClaims] = useState(false);
  const [generatingClaim, setGeneratingClaim] = useState(false);
  const [claimTypeChoice, setClaimTypeChoice] = useState<'OWNERSHIP_CLAIM' | 'BEARER_VIEW'>('OWNERSHIP_CLAIM');
  const [claimExpiryHours, setClaimExpiryHours] = useState(24);
  const [generatedClaimResult, setGeneratedClaimResult] = useState<{
    claimToken: string;
    claimUrl: string;
    qrPayload: string;
    expiresAt: string;
  } | null>(null);
  const [claimsMsg, setClaimsMsg] = useState<{ text: string; error?: boolean } | null>(null);

  // Event Analytics Modal State
  const [analyticsEvent, setAnalyticsEvent] = useState<EventItem | null>(null);
  const [analyticsData, setAnalyticsData] = useState<EventAnalyticsResponse | null>(null);
  const [loadingAnalytics, setLoadingAnalytics] = useState(false);
  const [analyticsError, setAnalyticsError] = useState<string | null>(null);

  // Create Collection Form state
  const [showNewCollectionModal, setShowNewCollectionModal] = useState(false);
  const [newCollectionTitle, setNewCollectionTitle] = useState('');
  const [newCollectionDesc, setNewCollectionDesc] = useState('');
  const [newCollectionCover, setNewCollectionCover] = useState('');
  const [creatingCollection, setCreatingCollection] = useState(false);

  // Upload State
  const [selectedUploadEventSlug, setSelectedUploadEventSlug] = useState<string>(preselectedEventSlug || '');
  const [uploadFiles, setUploadFiles] = useState<File[]>([]);
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState<{ current: number; total: number; success: number }>({
    current: 0,
    total: 0,
    success: 0,
  });
  const [uploadSuccessMsg, setUploadSuccessMsg] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  // Share feedback
  const [notice, setNotice] = useState<{text: string; error?: boolean} | null>(null);
  const [copiedSlug, setCopiedSlug] = useState<string | null>(null);

  useEffect(() => {
    setUser(getAuthUser());
    const onAuthChange = (e: any) => setUser(e.detail);
    window.addEventListener('auth-changed', onAuthChange);
    return () => window.removeEventListener('auth-changed', onAuthChange);
  }, []);

  const loadData = () => {
    setLoading(true);
    Promise.all([getEvents(), getCollections()])
      .then(([evs, cols]) => {
        setEvents(evs);
        setCollections(cols);
        if (!selectedUploadEventSlug && evs.length > 0) {
          setSelectedUploadEventSlug(evs[0].slug);
        }
        if (!queueEventSlug && evs.length > 0) {
          setQueueEventSlug(evs[0].slug);
        }
      })
      .catch(() => setNotice({text: t('We could not load this page.'), error: true}))
      .finally(() => setLoading(false));
  };

  const loadQueueData = async (slug: string) => {
    if (!slug) return;
    setLoadingQueue(true);
    try {
      const q = await getEventQueue(slug);
      setEventQueue(q);
    } catch (e: any) {
      console.warn('Could not load event queue:', e);
    } finally {
      setLoadingQueue(false);
    }
  };

  useEffect(() => {
    loadData();
  }, []);

  useEffect(() => {
    if (preselectedEventSlug) {
      setSelectedUploadEventSlug(preselectedEventSlug);
      setQueueEventSlug(preselectedEventSlug);
      setActiveTab('upload');
    }
  }, [preselectedEventSlug]);

  useEffect(() => {
    if (activeTab === 'queue' && queueEventSlug) {
      loadQueueData(queueEventSlug);
      const timer = setInterval(() => {
        loadQueueData(queueEventSlug);
      }, 3000);
      return () => clearInterval(timer);
    }
  }, [activeTab, queueEventSlug]);

  const handleRetryQueueFailed = async () => {
    if (!queueEventSlug || retryingQueue) return;
    setRetryingQueue(true);
    try {
      const res = await retryEventFailedMedia(queueEventSlug);
      setNotice({ text: res.message || `${res.retriedCount} media item(s) requeued for processing.` });
      await loadQueueData(queueEventSlug);
    } catch (err: any) {
      setNotice({ text: err.message || 'Failed to retry items.', error: true });
    } finally {
      setRetryingQueue(false);
    }
  };

  const handleRoleSwitch = async (newRole: 'ORGANIZER' | 'ATTENDEE') => {
    if (!user) return;
    try {
      const updated = await updateUserRole(user.id, newRole);
      setUser(updated);
    } catch (e: any) {
      setNotice({text: t('Could not change your role. Please try again.'), error: true});
    }
  };

  const handleCreateEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newEventTitle.trim()) return;
    setCreatingEvent(true);
    try {
      const created = await createEvent({
        title: newEventTitle.trim(),
        description: newEventDesc.trim() || undefined,
        location: newEventLocation.trim() || undefined,
        date: newEventDate ? new Date(newEventDate).toISOString() : undefined,
        collectionId: newEventCollectionId || undefined,
        coverUrl: newEventCover.trim() || undefined,
        accessMode: newEventAccessMode,
        organizerId: user?.id,
      });

      setShowNewEventModal(false);
      setNewEventTitle('');
      setNewEventDesc('');
      setNewEventLocation('');
      setNewEventCover('');
      setNewEventAccessMode('PUBLIC');
      loadData();
      setNotice({text: language === 'id' ? `Acara ${created.title} siap. Unggah foto untuk mulai mengisi galeri.` : `${created.title} is ready. Upload photos to start the gallery.`});
      setSelectedUploadEventSlug(created.slug);
      setActiveTab('upload');
    } catch (err: any) {
      setNotice({text: err.message || (language === 'id' ? 'Acara belum berhasil dibuat.' : 'Could not create your event.'), error: true});
    } finally {
      setCreatingEvent(false);
    }
  };

  const openInviteModal = async (ev: EventItem) => {
    setInvitingEvent(ev);
    setInviteEmail('');
    setCreatedInviteLink(null);
    try {
      const [invs, mems] = await Promise.all([
        listEventInvitations(ev.slug),
        listEventMembers(ev.slug),
      ]);
      setInvitationsList(invs);
      setMembersList(mems);
    } catch (e: any) {
      console.warn('Failed to load invitations/members:', e);
    }
  };

  const handleSendInvite = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!invitingEvent || !inviteEmail.trim()) return;
    setSendingInvite(true);
    try {
      const res = await createEventInvitation(invitingEvent.slug, { email: inviteEmail.trim() });
      setCreatedInviteLink(res.inviteLink);
      setInviteEmail('');
      const updatedInvs = await listEventInvitations(invitingEvent.slug);
      setInvitationsList(updatedInvs);
      setNotice({ text: t('Invitation created successfully!') });
    } catch (err: any) {
      setNotice({ text: err.message || 'Failed to create invitation', error: true });
    } finally {
      setSendingInvite(false);
    }
  };

  const handleRevokeInvite = async (id: string) => {
    if (!invitingEvent) return;
    try {
      await revokeEventInvitation(invitingEvent.slug, id);
      const updatedInvs = await listEventInvitations(invitingEvent.slug);
      setInvitationsList(updatedInvs);
      setNotice({ text: t('Invitation revoked.') });
    } catch (err: any) {
      setNotice({ text: err.message || 'Failed to revoke invitation', error: true });
    }
  };

  const handleRemoveMember = async (userId: string) => {
    if (!invitingEvent) return;
    try {
      await removeEventMember(invitingEvent.slug, userId);
      const updatedMems = await listEventMembers(invitingEvent.slug);
      setMembersList(updatedMems);
      setNotice({ text: t('Member removed from event.') });
    } catch (err: any) {
      setNotice({ text: err.message || 'Failed to remove member', error: true });
    }
  };

  const openBoothTemplateModal = async (ev: EventItem) => {
    setTemplateEvent(ev);
    setTemplateMsg(null);
    setLoadingTemplate(true);
    try {
      const res = await getEventBoothTemplate(ev.slug);
      const tmpl = res.template || {};
      setTemplateForm({
        name: tmpl.name || `${ev.title} Photobooth`,
        layout: tmpl.layout || '4-cut',
        style: tmpl.style || 'signature',
        primaryColor: tmpl.primaryColor || '#5076AE',
        backgroundColor: tmpl.backgroundColor || '#DDE9F8',
        textColor: tmpl.textColor || '#304B70',
        borderColor: tmpl.borderColor || '#A7BEDC',
        overlayUrl: tmpl.overlayUrl || '',
        logoUrl: tmpl.logoUrl || ev.coverUrl || '',
        customTitle: tmpl.customTitle || ev.title,
        customSubtitle: tmpl.customSubtitle || 'Capture at moment',
        poseGuidanceText: Array.isArray(tmpl.poseGuidance)
          ? tmpl.poseGuidance.join(', ')
          : 'Warm smile, Peace sign, Candid or silly, Heart hands',
      });
    } catch (e: any) {
      console.warn('Failed to load booth template:', e);
    } finally {
      setLoadingTemplate(false);
    }
  };

  const handleSaveBoothTemplate = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!templateEvent) return;
    setSavingTemplate(true);
    setTemplateMsg(null);
    try {
      const poses = templateForm.poseGuidanceText
        .split(',')
        .map((p) => p.trim())
        .filter((p) => p.length > 0);

      await updateEventBoothTemplate(templateEvent.slug, {
        name: templateForm.name,
        layout: templateForm.layout,
        style: templateForm.style,
        primaryColor: templateForm.primaryColor || null,
        backgroundColor: templateForm.backgroundColor || null,
        textColor: templateForm.textColor || null,
        borderColor: templateForm.borderColor || null,
        overlayUrl: templateForm.overlayUrl || null,
        logoUrl: templateForm.logoUrl || null,
        customTitle: templateForm.customTitle || null,
        customSubtitle: templateForm.customSubtitle || null,
        poseGuidance: poses,
      });

      setTemplateMsg({ text: t('Photobooth template saved successfully!') });
    } catch (err: any) {
      setTemplateMsg({ text: err.message || 'Failed to save booth template', error: true });
    } finally {
      setSavingTemplate(false);
    }
  };

  const handleResetBoothTemplate = async () => {
    if (!templateEvent) return;
    setSavingTemplate(true);
    setTemplateMsg(null);
    try {
      await resetEventBoothTemplate(templateEvent.slug);
      setTemplateMsg({ text: t('Photobooth template reset to default CAM. styles.') });
      openBoothTemplateModal(templateEvent);
    } catch (err: any) {
      setTemplateMsg({ text: err.message || 'Failed to reset booth template', error: true });
    } finally {
      setSavingTemplate(false);
    }
  };

  const openClaimsModal = async (ev: EventItem) => {
    setClaimsEvent(ev);
    setClaimsMsg(null);
    setGeneratedClaimResult(null);
    setLoadingClaims(true);
    try {
      const res = await listEventClaims(ev.slug);
      setClaimsList(res.claims || []);
    } catch (e: any) {
      console.warn('Failed to load event claims:', e);
    } finally {
      setLoadingClaims(false);
    }
  };

  const handleGenerateClaim = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!claimsEvent) return;
    setGeneratingClaim(true);
    setClaimsMsg(null);
    try {
      const res = await generateSessionClaim({
        eventSlug: claimsEvent.slug,
        claimType: claimTypeChoice,
        expiresInHours: claimExpiryHours,
      });
      setGeneratedClaimResult(res);
      setClaimsMsg({ text: t('QR claim token generated successfully!') });
      const updated = await listEventClaims(claimsEvent.slug);
      setClaimsList(updated.claims || []);
    } catch (err: any) {
      setClaimsMsg({ text: err.message || 'Failed to generate claim token', error: true });
    } finally {
      setGeneratingClaim(false);
    }
  };

  const openAnalyticsModal = async (ev: EventItem) => {
    setAnalyticsEvent(ev);
    setAnalyticsData(null);
    setAnalyticsError(null);
    setLoadingAnalytics(true);
    try {
      const res = await getEventAnalytics(ev.slug);
      setAnalyticsData(res);
    } catch (err: any) {
      setAnalyticsError(err.message || 'Failed to load event analytics');
    } finally {
      setLoadingAnalytics(false);
    }
  };

  const handleRevokeClaim = async (claimId: string) => {
    if (!claimsEvent) return;
    try {
      await revokeSessionClaim(claimId);
      const updated = await listEventClaims(claimsEvent.slug);
      setClaimsList(updated.claims || []);
      setClaimsMsg({ text: t('Claim token revoked.') });
    } catch (err: any) {
      setClaimsMsg({ text: err.message || 'Failed to revoke claim token', error: true });
    }
  };

  const handleCreateCollection = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newCollectionTitle.trim()) return;
    setCreatingCollection(true);
    try {
      const created = await createCollection({
        title: newCollectionTitle.trim(),
        description: newCollectionDesc.trim() || undefined,
        coverUrl: newCollectionCover.trim() || undefined,
        organizerId: user?.id,
      });

      setShowNewCollectionModal(false);
      setNewCollectionTitle('');
      setNewCollectionDesc('');
      setNewCollectionCover('');
      loadData();
      setNotice({text: language === 'id' ? `Koleksi ${created.title} berhasil dibuat.` : `${created.title} was created.`});
    } catch (err: any) {
      setNotice({text: err.message || (language === 'id' ? 'Koleksi belum berhasil dibuat.' : 'Could not create your collection.'), error: true});
    } finally {
      setCreatingCollection(false);
    }
  };

  const handleFileSelection = (e: React.ChangeEvent<HTMLInputElement>) => {
    if (e.target.files && e.target.files.length > 0) {
      const filesArray = Array.from(e.target.files);
      setUploadFiles((prev) => [...prev, ...filesArray]);
    }
  };

  const handleStartUpload = async () => {
    if (!selectedUploadEventSlug || uploadFiles.length === 0) return;
    setUploading(true);
    setUploadSuccessMsg(null);
    let successCount = 0;
    const failedFiles: File[] = [];

    const token = getAuthToken();

    for (let i = 0; i < uploadFiles.length; i++) {
      const file = uploadFiles[i];
      setUploadProgress({ current: i + 1, total: uploadFiles.length, success: successCount });

      try {
        const res = await uploadFileResumable(file, {
          eventSlug: selectedUploadEventSlug,
        });

        if (res.success) {
          successCount++;
        } else {
          failedFiles.push(file);
        }
      } catch (err) {
        console.error('File upload error:', err);
        failedFiles.push(file);
      }
    }

    setUploading(false);
    setUploadFiles(failedFiles);
    setUploadProgress({current: uploadFiles.length, total: uploadFiles.length, success: successCount});
    setUploadSuccessMsg(language === 'id' ? `${successCount} media berhasil diunggah. ${failedFiles.length ? `${failedFiles.length} berkas belum berhasil; berkas tersebut tetap dipilih untuk dicoba lagi.` : 'Foto sedang diproses agar tamu dapat menemukan momennya.'}` : `${successCount} items uploaded. ${failedFiles.length ? `${failedFiles.length} failed; they remain selected so you can retry.` : 'Photos are being processed so guests can find their moments.'}`);
    loadData();
  };

  const copyShareLink = async (slug: string, isCollection = false, accessKey?: string | null) => {
    if (typeof window === 'undefined') return;
    let url = `${window.location.origin}/${isCollection ? 'collections' : 'events'}/${slug}`;
    if (!isCollection && accessKey) {
      url += `?accessKey=${encodeURIComponent(accessKey)}`;
    }
    try { await navigator.clipboard.writeText(url); } catch { setNotice({text: t('Could not copy the link. Please copy the URL from your browser.'), error: true}); return; }
    setCopiedSlug(slug);
    setTimeout(() => setCopiedSlug(null), 2500);
  };

  const formatDate = (isoString: string) => {
    try {
      const d = new Date(isoString);
      return d.toLocaleDateString(language === 'id' ? 'id-ID' : 'en-GB', {
        day: 'numeric',
        month: 'short',
        year: 'numeric',
      });
    } catch {
      return isoString;
    }
  };

  const handleOpenBooth = () => {
    if (user) {
      setShowSelfieModal(true);
    } else {
      setShowAuthModal(true);
    }
  };

  return (
    <main className="cam-page cam-existing-page min-h-screen bg-[#F3F7FC] text-[#223751] font-sans pb-28">
      <Navbar user={user} onOpenAuth={() => setShowAuthModal(true)} onOpenSelfie={handleOpenBooth} />

      {notice && <div className="cam-inline-notice studio-container" role={notice.error ? 'alert' : 'status'}><p>{notice.text}</p><button onClick={() => setNotice(null)} aria-label={t('Close modal')}><X size={16}/></button></div>}
      {/* Header Banner */}
      <section className="border-b border-[#223751]/10 bg-white/70">
        <div className="max-w-7xl mx-auto px-6 py-10">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-6">
            <div>
              <div className="flex items-center gap-2 mb-2">
                <span className="px-2.5 py-0.5 bg-[#223751] text-white rounded text-[11px] font-mono uppercase tracking-wider">
                  {t("Organiser studio")}</span>
                {(user?.role === 'ORGANIZER' || user?.role === 'ADMIN') ? (
                  <span className="px-2.5 py-0.5 bg-emerald-100 text-emerald-800 rounded text-[11px] font-mono flex items-center gap-1">
                    <ShieldCheck size={12} /> {t("Organiser account")}</span>
                ) : (
                  <span className="px-2.5 py-0.5 bg-amber-100 text-amber-800 rounded text-[11px] font-mono">
                    {t("Guest mode")}</span>
                )}
              </div>
              <h1 className="text-3xl md:text-4xl font-serif font-light text-[#223751]">
                {t("A home for every event")}</h1>
              <p className="text-sm text-gray-600 font-sans mt-1">
                {t("Create an event, gather it into a collection, share its link, and upload memories for your guests.")}</p>
            </div>

            <div className="flex flex-wrap items-center gap-3">
              <Link href="/portal" className="px-4 py-2 border border-[#223751]/20 rounded text-sm">{language === 'id' ? 'Portal panitia' : 'Staff portal'}</Link>
              <button
                onClick={() => setShowNewEventModal(true)}
                className="px-5 py-2.5 bg-[#5076AE] hover:bg-[#3d5e8f] text-white rounded text-xs font-mono uppercase tracking-wider flex items-center gap-2 shadow-sm transition-all"
              >
                <Plus size={15} />
                <span>{t("Create event")}</span>
              </button>
            </div>
          </div>

          {/* Quick Metrics */}
          <div className="mt-8 pt-6 border-t border-[#223751]/10 flex flex-wrap items-center gap-8 text-xs font-mono">
            <div>
              <span className="text-gray-400 uppercase tracking-widest block text-[10px]">{t("Events")}</span>
              <span className="text-xl font-bold text-[#223751]">{events.length}</span>
            </div>
            <div>
              <span className="text-gray-400 uppercase tracking-widest block text-[10px]">{t("Collections")}</span>
              <span className="text-xl font-bold text-[#223751]">{collections.length}</span>
            </div>
            <div>
              <span className="text-gray-400 uppercase tracking-widest block text-[10px]">{t("Photos & videos managed")}</span>
              <span className="text-xl font-bold text-[#223751]">
                {events.reduce((acc, ev) => acc + (ev.mediaCount || 0), 0)}
              </span>
            </div>
          </div>
        </div>
      </section>

      {/* Main Container */}
      <div className="max-w-7xl mx-auto px-6 mt-8">
        {/* Navigation Tabs */}
        <div className="flex items-center gap-3 border-b border-[#223751]/15 pb-4 mb-8">
          <button
            onClick={() => setActiveTab('events')}
            className={`px-5 py-2.5 rounded text-xs font-mono uppercase tracking-wider transition-all flex items-center gap-2 ${
              activeTab === 'events'
                ? 'bg-[#223751] text-white shadow-sm'
                : 'bg-white/80 text-gray-600 hover:text-[#223751] hover:bg-white'
            }`}
          >
            <Camera size={15} />
            <span>{t("Events (")}{events.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('collections')}
            className={`px-5 py-2.5 rounded text-xs font-mono uppercase tracking-wider transition-all flex items-center gap-2 ${
              activeTab === 'collections'
                ? 'bg-[#223751] text-white shadow-sm'
                : 'bg-white/80 text-gray-600 hover:text-[#223751] hover:bg-white'
            }`}
          >
            <Layers size={15} />
            <span>{t("Collections (")}{collections.length})</span>
          </button>

          <button
            onClick={() => setActiveTab('upload')}
            className={`px-5 py-2.5 rounded text-xs font-mono uppercase tracking-wider transition-all flex items-center gap-2 ${
              activeTab === 'upload'
                ? 'bg-[#223751] text-white shadow-sm'
                : 'bg-white/80 text-gray-600 hover:text-[#223751] hover:bg-white'
            }`}
          >
            <UploadCloud size={15} />
            <span>{t("Upload event photos")}</span>
          </button>

          <button
            onClick={() => setActiveTab('queue')}
            className={`px-5 py-2.5 rounded text-xs font-mono uppercase tracking-wider transition-all flex items-center gap-2 ${
              activeTab === 'queue'
                ? 'bg-[#223751] text-white shadow-sm'
                : 'bg-white/80 text-gray-600 hover:text-[#223751] hover:bg-white'
            }`}
          >
            <Clock size={15} />
            <span>{t("Processing queue")}</span>
          </button>

          <button
            onClick={() => setActiveTab('leads')}
            className={`px-5 py-2.5 rounded text-xs font-mono uppercase tracking-wider transition-all flex items-center gap-2 ${
              activeTab === 'leads'
                ? 'bg-[#223751] text-white shadow-sm'
                : 'bg-white/80 text-gray-600 hover:text-[#223751] hover:bg-white'
            }`}
          >
            <Users size={15} />
            <span>{t("Data Peserta & Leads")}</span>
          </button>
        </div>

        {/* TAB 1: EVENTS LIST */}
        {activeTab === 'events' && (
          <div>
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xs font-mono uppercase tracking-wider text-gray-500">
                {t("Your events")}</h2>
              <button
                onClick={() => setShowNewEventModal(true)}
                className="text-xs font-mono text-[#5076AE] hover:underline flex items-center gap-1"
              >
                <Plus size={13} />
                <span>{t("Add event")}</span>
              </button>
            </div>

            {loading ? (
              <div className="text-center py-20">
                <div className="w-10 h-10 border-4 border-[#5076AE] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                <p className="text-xs font-mono uppercase tracking-wider text-gray-500">{t("Loading events…")}</p>
              </div>
            ) : events.length === 0 ? (
              <div className="bg-white rounded-xl border border-[#223751]/10 p-12 text-center max-w-xl mx-auto shadow-sm">
                <Camera size={36} className="text-gray-400 mx-auto mb-3" />
                <h3 className="text-xl font-serif font-light mb-2">{t("Your first event starts here")}</h3>
                <p className="text-sm text-gray-500 font-sans mb-6">
                  {t("Create your first event to start collecting memories.")}</p>
                <button
                  onClick={() => setShowNewEventModal(true)}
                  className="px-5 py-2.5 bg-[#5076AE] text-white rounded text-xs font-mono uppercase tracking-wider hover:bg-[#3d5e8f]"
                >
                  {t("Create your first event")}</button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {events.map((ev) => (
                  <div
                    key={ev.id}
                    className="bg-white rounded-xl overflow-hidden border border-[#223751]/10 shadow-sm hover:shadow-md transition-all flex flex-col justify-between"
                  >
                    <div>
                      <div className="relative aspect-[16/9] bg-gray-100 overflow-hidden">
                        {ev.coverUrl ? (
                          <img
                            src={ev.coverUrl.startsWith('http') ? ev.coverUrl : `${API_BASE}${ev.coverUrl}`}
                            alt={ev.title}
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <div className="w-full h-full flex items-center justify-center bg-[#223751]/5 text-gray-400">
                            <Camera size={32} />
                          </div>
                        )}
                        <div className="absolute bottom-2 right-2 px-2 py-0.5 bg-black/70 backdrop-blur-sm text-white rounded text-[10px] font-mono">
                          {ev.mediaCount || 0} {t("Photos & videos")}</div>
                        {ev.collection && (
                          <div className="absolute top-2 left-2 px-2 py-0.5 bg-white/90 backdrop-blur-sm text-[#223751] rounded text-[10px] font-mono">
                            {ev.collection.title}
                          </div>
                        )}
                        <div className="absolute top-2 right-2 px-2 py-0.5 rounded text-[10px] font-mono backdrop-blur-sm flex items-center gap-1">
                          {ev.accessMode === 'INVITED_ONLY' ? (
                            <span className="bg-rose-600/90 text-white px-1.5 py-0.5 rounded flex items-center gap-1">
                              <Lock size={10} /> {t("Invited Only")}
                            </span>
                          ) : ev.accessMode === 'UNLISTED' ? (
                            <span className="bg-amber-600/90 text-white px-1.5 py-0.5 rounded flex items-center gap-1">
                              <Key size={10} /> {t("Unlisted")}
                            </span>
                          ) : (
                            <span className="bg-emerald-600/90 text-white px-1.5 py-0.5 rounded flex items-center gap-1">
                              <Globe size={10} /> {t("Public")}
                            </span>
                          )}
                        </div>
                      </div>

                      <div className="p-5">
                        <h3 className="text-lg font-serif font-medium text-[#223751] mb-2 line-clamp-1">
                          {ev.title}
                        </h3>
                        {ev.description && (
                          <p className="text-xs text-gray-600 line-clamp-2 leading-relaxed mb-4">
                            {ev.description}
                          </p>
                        )}
                        <div className="flex items-center gap-4 text-xs font-mono text-gray-500 mb-2">
                          <span className="flex items-center gap-1">
                            <Calendar size={13} className="text-[#5076AE]" />
                            {formatDate(ev.date)}
                          </span>
                          {ev.location && (
                            <span className="flex items-center gap-1 truncate">
                              <MapPin size={13} className="text-[#5076AE]" />
                              {ev.location}
                            </span>
                          )}
                        </div>
                      </div>
                    </div>

                    {/* Event Controls */}
                    <div className="p-4 bg-gray-50/70 border-t border-[#223751]/10 flex items-center justify-between gap-2 text-xs font-mono">
                      <Link
                        href={`/events/${ev.slug}`}
                        className="px-3 py-1.5 bg-[#223751] text-white hover:bg-[#5076AE] rounded flex items-center gap-1 transition-colors"
                      >
                        <span>{t("View gallery")}</span>
                        <ArrowUpRight size={13} />
                      </Link>

                      <div className="flex items-center gap-2">
                        <button
                          onClick={() => openAnalyticsModal(ev)}
                          className="px-2.5 py-1.5 border border-[#223751]/20 bg-white hover:bg-gray-100 rounded flex items-center gap-1 transition-colors"
                          title={t("View event analytics and metrics")}
                        >
                          <BarChart3 size={13} />
                          <span className="hidden sm:inline">{t("Analytics")}</span>
                        </button>

                        <button
                          onClick={() => {
                            setSelectedLeadsEventId(ev.id);
                            setActiveTab('leads');
                            loadLeadsData(ev.id);
                          }}
                          className="px-2.5 py-1.5 border border-[#223751]/20 bg-white hover:bg-gray-100 rounded flex items-center gap-1 transition-colors"
                          title={t("Lihat data peserta & leads photobooth")}
                        >
                          <Users size={13} />
                          <span className="hidden sm:inline">{t("Leads")}</span>
                        </button>

                        <button
                          onClick={() => openClaimsModal(ev)}
                          className="px-2.5 py-1.5 border border-[#223751]/20 bg-white hover:bg-gray-100 rounded flex items-center gap-1 transition-colors"
                          title={t("Manage QR retrieval and photo claims")}
                        >
                          <QrCode size={13} />
                          <span className="hidden sm:inline">{t("Claims")}</span>
                        </button>

                        <button
                          onClick={() => openBoothTemplateModal(ev)}
                          className="px-2.5 py-1.5 border border-[#223751]/20 bg-white hover:bg-gray-100 rounded flex items-center gap-1 transition-colors"
                          title={t("Configure photobooth template and brand assets")}
                        >
                          <Palette size={13} />
                          <span className="hidden sm:inline">{t("Booth")}</span>
                        </button>

                        <button
                          onClick={() => openInviteModal(ev)}
                          className="px-2.5 py-1.5 border border-[#223751]/20 bg-white hover:bg-gray-100 rounded flex items-center gap-1 transition-colors"
                          title={t("Manage event members and invitations")}
                        >
                          <UserPlus size={13} />
                          <span className="hidden sm:inline">{t("Members")}</span>
                        </button>

                        <button
                          onClick={() => {
                            setSelectedUploadEventSlug(ev.slug);
                            setActiveTab('upload');
                          }}
                          className="px-3 py-1.5 border border-[#223751]/20 bg-white hover:bg-gray-100 rounded flex items-center gap-1 transition-colors"
                          title={t("Upload photos to this event")}
                        >
                          <UploadCloud size={13} />
                          <span>{t("Upload")}</span>
                        </button>

                        <button
                          onClick={() => copyShareLink(ev.slug, false, ev.accessKey)}
                          className="px-2.5 py-1.5 border border-[#223751]/20 bg-white hover:bg-gray-100 rounded transition-colors"
                          title={t("Copy event link")}
                        >
                          {copiedSlug === ev.slug ? <Check size={14} className="text-emerald-600" /> : <Share2 size={14} />}
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 2: COLLECTIONS LIST */}
        {activeTab === 'collections' && (
          <div>
            <div className="flex items-center justify-between mb-6">
              <h2 className="text-xs font-mono uppercase tracking-wider text-gray-500">
                {t("Collections & stories")}</h2>
              <button
                onClick={() => setShowNewCollectionModal(true)}
                className="text-xs font-mono text-[#5076AE] hover:underline flex items-center gap-1"
              >
                <Plus size={13} />
                <span>{t("Create collection")}</span>
              </button>
            </div>

            {loading ? (
              <div className="text-center py-20">
                <div className="w-10 h-10 border-4 border-[#5076AE] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                <p className="text-xs font-mono uppercase tracking-wider text-gray-500">{t("Loading collections…")}</p>
              </div>
            ) : collections.length === 0 ? (
              <div className="bg-white rounded-xl border border-[#223751]/10 p-12 text-center max-w-xl mx-auto shadow-sm">
                <Layers size={36} className="text-gray-400 mx-auto mb-3" />
                <h3 className="text-xl font-serif font-light mb-2">{t("Room for your first collection")}</h3>
                <p className="text-sm text-gray-500 font-sans mb-6">
                  {t("Group related events into collections, from annual gatherings to wedding celebrations.")}</p>
                <button
                  onClick={() => setShowNewCollectionModal(true)}
                  className="px-5 py-2.5 bg-[#5076AE] text-white rounded text-xs font-mono uppercase tracking-wider hover:bg-[#3d5e8f]"
                >
                  {t("Create collection")}</button>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                {collections.map((col) => (
                  <div
                    key={col.id}
                    className="bg-white rounded-xl overflow-hidden border border-[#223751]/10 shadow-sm hover:shadow-md transition-all flex flex-col justify-between"
                  >
                    <div className="p-6">
                      <div className="flex items-start justify-between gap-4 mb-2">
                        <div>
                          <span className="text-[10px] font-mono uppercase tracking-widest text-[#5076AE] block mb-1">
                            {t("Collection")}</span>
                          <h3 className="text-xl font-serif font-medium text-[#223751]">
                            {col.title}
                          </h3>
                        </div>
                        <span className="px-2.5 py-1 bg-gray-100 rounded text-xs font-mono text-[#223751]">
                          {col.eventsCount || 0} {t("Events")}</span>
                      </div>

                      {col.description && (
                        <p className="text-xs text-gray-600 line-clamp-2 leading-relaxed mb-4">
                          {col.description}
                        </p>
                      )}

                      <div className="text-xs font-mono text-gray-500">
                        {col.totalMediaCount || 0} {t("Photos & videos")}</div>
                    </div>

                    <div className="p-4 bg-gray-50/70 border-t border-[#223751]/10 flex items-center justify-between text-xs font-mono">
                      <Link
                        href={`/collections/${col.slug}`}
                        className="px-3 py-1.5 bg-[#223751] text-white hover:bg-[#5076AE] rounded flex items-center gap-1 transition-colors"
                      >
                        <span>{t("View collection")}</span>
                        <ArrowUpRight size={13} />
                      </Link>

                      <button
                        onClick={() => copyShareLink(col.slug, true)}
                        className="px-3 py-1.5 border border-[#223751]/20 bg-white hover:bg-gray-100 rounded flex items-center gap-1 transition-colors"
                      >
                        {copiedSlug === col.slug ? <Check size={14} className="text-emerald-600" /> : <Share2 size={14} />}
                        <span>{t("Copy link")}</span>
                      </button>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* TAB 3: UPLOAD MEDIA TO EVENT */}
        {activeTab === 'upload' && (
          <div className="max-w-3xl mx-auto">
            <div className="bg-white rounded-xl border border-[#223751]/10 p-8 shadow-sm">
              <div className="flex items-center gap-3 mb-6 pb-6 border-b border-[#223751]/10">
                <div className="w-10 h-10 rounded-lg bg-[#5076AE]/10 text-[#5076AE] flex items-center justify-center">
                  <UploadCloud size={22} />
                </div>
                <div>
                  <h2 className="text-xl font-serif font-light text-[#223751]">
                    {t("Upload memories to your event")}</h2>
                  <p className="text-xs text-gray-500 font-sans">
                    {t("Photos and videos are processed in the background so guests can find their moments.")}</p>
                </div>
              </div>

              {/* Target Event Selector */}
              <div className="mb-6">
                <label className="block text-xs font-mono uppercase tracking-wider text-gray-600 mb-2">
                  {t("Choose an event:")}</label>
                <select
                  value={selectedUploadEventSlug}
                  onChange={(e) => setSelectedUploadEventSlug(e.target.value)}
                  className="w-full px-4 py-2.5 bg-gray-50 border border-[#223751]/20 rounded text-sm text-[#223751] font-sans focus:outline-none focus:border-[#5076AE]"
                >
                  {events.map((ev) => (
                    <option key={ev.id} value={ev.slug}>
                      {ev.title} ({formatDate(ev.date)})
                    </option>
                  ))}
                </select>
              </div>

              {/* File Dropzone */}
              <div
                role="button" tabIndex={0} onKeyDown={(event) => { if(event.key === 'Enter' || event.key === ' ') { event.preventDefault(); fileInputRef.current?.click(); } }}
                onDragOver={(event) => event.preventDefault()}
                onDrop={(event) => { event.preventDefault(); if(!uploading) setUploadFiles((prev) => [...prev, ...Array.from(event.dataTransfer.files)]); }}
                onClick={() => { if(!uploading) fileInputRef.current?.click(); }}
                className="border-2 border-dashed border-[#5076AE]/40 hover:border-[#5076AE] bg-[#F3F7FC]/60 rounded-xl p-8 text-center cursor-pointer transition-colors mb-6"
              >
                <input
                  type="file"
                  multiple
                  ref={fileInputRef}
                  onChange={handleFileSelection}
                  accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime"
                  className="hidden"
                />
                <Camera size={36} className="text-[#5076AE] mx-auto mb-3" />
                <h4 className="text-sm font-serif font-medium text-[#223751] mb-1">
                  {t("Choose files or drag them here")}</h4>
                <p className="text-xs text-gray-500 font-sans">
                  {t("JPG, PNG, WebP, MP4, MOV · photos up to 15 MB, videos up to 3 GB")}</p>
              </div>

              {/* Staged files list */}
              {uploadFiles.length > 0 && (
                <div className="mb-6">
                  <div className="flex items-center justify-between text-xs font-mono text-gray-600 mb-2">
                    <span>{uploadFiles.length} {" "}{t("files selected:")}</span>
                    <button
                      disabled={uploading}
                      onClick={() => setUploadFiles([])}
                      className="text-red-600 hover:underline"
                    >
                      {t("Clear selection")}</button>
                  </div>
                  <div className="max-h-48 overflow-y-auto space-y-1.5 border border-[#223751]/10 rounded-lg p-2 bg-gray-50/50">
                    {uploadFiles.map((f, i) => (
                      <div
                        key={i}
                        className="flex items-center justify-between text-xs font-mono text-gray-700 bg-white p-2 rounded border border-gray-100"
                      >
                        <span className="truncate max-w-[70%]">{f.name}</span>
                        <span className="text-gray-400">{(f.size / (1024 * 1024)).toFixed(1)} MB</span>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Progress & Upload Button */}
              {uploading ? (
                <div className="space-y-3">
                  <div className="flex items-center justify-between text-xs font-mono text-gray-600">
                    <span>{t("Uploading file")}{" "}{uploadProgress.current} {" "}{t("of")}{" "}{uploadProgress.total}...</span>
                    <span>{Math.round((uploadProgress.current / uploadProgress.total) * 100)}%</span>
                  </div>
                  <div className="w-full bg-gray-200 h-2 rounded-full overflow-hidden">
                    <div
                      className="bg-[#5076AE] h-full transition-all duration-300"
                      style={{ width: `${(uploadProgress.current / uploadProgress.total) * 100}%` }}
                    />
                  </div>
                </div>
              ) : (
                <button
                  disabled={uploadFiles.length === 0 || !selectedUploadEventSlug}
                  onClick={handleStartUpload}
                  className="w-full py-3.5 bg-[#223751] hover:bg-[#5076AE] disabled:bg-gray-300 text-white rounded font-mono text-xs uppercase tracking-wider transition-colors shadow-sm flex items-center justify-center gap-2"
                >
                  <UploadCloud size={16} />
                  <span>{t("Upload (")}{uploadFiles.length} {" "}{t("files)")}</span>
                </button>
              )}

              {uploadSuccessMsg && (
                <div className="mt-4 p-4 bg-emerald-50 border border-emerald-200 rounded-lg text-xs font-sans text-emerald-800 flex items-start gap-2">
                  <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                  <span>{uploadSuccessMsg}</span>
                </div>
              )}
            </div>
          </div>
        )}

        {/* TAB 4: QUEUE & PROCESSING */}
        {activeTab === 'queue' && (
          <div className="max-w-4xl mx-auto space-y-6">
            <div className="bg-white rounded-xl border border-[#223751]/10 p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#223751]/10">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-[#5076AE]/10 text-[#5076AE] flex items-center justify-center">
                    <Clock size={22} />
                  </div>
                  <div>
                    <h2 className="text-xl font-serif font-light text-[#223751]">
                      {t("Event Processing Queue")}
                    </h2>
                    <p className="text-xs text-gray-500 font-sans">
                      {t("Monitor photo indexing, recoverable leases, and estimated completion times.")}
                    </p>
                  </div>
                </div>

                {/* Event Selector */}
                <div className="flex items-center gap-2">
                  <span className="text-xs font-mono text-gray-500 uppercase">{t("Event:")}</span>
                  <select
                    value={queueEventSlug}
                    onChange={(e) => setQueueEventSlug(e.target.value)}
                    className="px-3 py-1.5 bg-gray-50 border border-[#223751]/20 rounded text-xs text-[#223751] font-sans focus:outline-none focus:border-[#5076AE]"
                  >
                    {events.map((ev) => (
                      <option key={ev.id} value={ev.slug}>
                        {ev.title}
                      </option>
                    ))}
                  </select>
                  <button
                    onClick={() => loadQueueData(queueEventSlug)}
                    disabled={loadingQueue}
                    className="p-1.5 border border-[#223751]/20 rounded hover:bg-gray-100 transition-colors"
                    title={t("Refresh queue")}
                  >
                    <RefreshCw size={14} className={loadingQueue ? 'animate-spin text-[#5076AE]' : 'text-gray-600'} />
                  </button>
                </div>
              </div>

              {/* Estimated waiting time banner */}
              {eventQueue && (
                <div className="my-6 p-4 rounded-lg bg-[#F3F7FC] border border-[#5076AE]/20 flex flex-col sm:flex-row sm:items-center justify-between gap-3 text-xs font-sans text-[#223751]">
                  <div className="flex items-center gap-2.5">
                    <Clock size={16} className="text-[#5076AE] shrink-0" />
                    <div>
                      <span className="font-semibold block">
                        {language === 'id' ? eventQueue.estimate.labelId : eventQueue.estimate.labelEn}
                      </span>
                      <span className="text-[11px] text-gray-500 font-mono">
                        {t("Worker concurrency: 1 (single-worker) · Auto crash recovery active")}
                      </span>
                    </div>
                  </div>
                  <div className="text-right shrink-0">
                    <span className="font-mono text-[11px] text-gray-600">
                      {eventQueue.queue.searchable} / {eventQueue.queue.uploaded} {t("ready to search")}
                    </span>
                  </div>
                </div>
              )}

              {/* Queue Metrics Cards */}
              {eventQueue ? (
                <div className="grid grid-cols-2 sm:grid-cols-5 gap-3 mb-6">
                  <div className="p-3 bg-gray-50 border border-gray-100 rounded-lg text-center">
                    <span className="text-[10px] font-mono text-gray-400 uppercase tracking-widest block">{t("Uploaded")}</span>
                    <span className="text-lg font-bold text-[#223751]">{eventQueue.queue.uploaded}</span>
                  </div>
                  <div className="p-3 bg-emerald-50/60 border border-emerald-100 rounded-lg text-center">
                    <span className="text-[10px] font-mono text-emerald-700 uppercase tracking-widest block">{t("Ready")}</span>
                    <span className="text-lg font-bold text-emerald-800">{eventQueue.queue.searchable}</span>
                  </div>
                  <div className="p-3 bg-amber-50/60 border border-amber-100 rounded-lg text-center">
                    <span className="text-[10px] font-mono text-amber-700 uppercase tracking-widest block">{t("In Queue")}</span>
                    <span className="text-lg font-bold text-amber-800">{eventQueue.queue.pending}</span>
                  </div>
                  <div className="p-3 bg-blue-50/60 border border-blue-100 rounded-lg text-center">
                    <span className="text-[10px] font-mono text-blue-700 uppercase tracking-widest block">{t("Processing")}</span>
                    <span className="text-lg font-bold text-blue-800">{eventQueue.queue.processing}</span>
                  </div>
                  <div className="p-3 bg-rose-50/60 border border-rose-100 rounded-lg text-center">
                    <span className="text-[10px] font-mono text-rose-700 uppercase tracking-widest block">{t("Failed")}</span>
                    <span className="text-lg font-bold text-rose-800">{eventQueue.queue.failed}</span>
                  </div>
                </div>
              ) : loadingQueue ? (
                <div className="text-center py-12">
                  <div className="w-8 h-8 border-3 border-[#5076AE] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                  <p className="text-xs font-mono text-gray-500">{t("Loading queue metrics…")}</p>
                </div>
              ) : null}

              {/* Retry Failed Items Banner */}
              {eventQueue && eventQueue.queue.failed > 0 && (
                <div className="mb-6 p-4 rounded-lg bg-rose-50 border border-rose-200 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                  <div className="flex items-center gap-2 text-xs font-sans text-rose-800">
                    <AlertTriangle size={16} className="text-rose-600 shrink-0" />
                    <span>
                      {eventQueue.queue.failed} {t("media item(s) encountered processing errors.")}
                    </span>
                  </div>
                  <button
                    onClick={handleRetryQueueFailed}
                    disabled={retryingQueue}
                    className="px-4 py-2 bg-rose-600 hover:bg-rose-700 text-white rounded text-xs font-mono uppercase tracking-wider flex items-center gap-2 disabled:bg-rose-300 transition-colors"
                  >
                    {retryingQueue ? <RefreshCw size={13} className="animate-spin" /> : <RefreshCw size={13} />}
                    <span>{t("Retry Failed Items")}</span>
                  </button>
                </div>
              )}

              {/* Queue Items Table */}
              {eventQueue && eventQueue.items.length > 0 ? (
                <div className="border border-gray-100 rounded-lg overflow-hidden">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs font-sans">
                      <thead className="bg-gray-50 text-gray-500 uppercase text-[10px] tracking-wider border-b border-gray-200 font-mono">
                        <tr>
                          <th className="py-2.5 px-4">{t("Thumbnail")}</th>
                          <th className="py-2.5 px-4">ID</th>
                          <th className="py-2.5 px-4">{t("Type")}</th>
                          <th className="py-2.5 px-4">{t("Status")}</th>
                          <th className="py-2.5 px-4">{t("Attempts")}</th>
                          <th className="py-2.5 px-4">{t("Details / Error")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {eventQueue.items.map((item) => (
                          <tr key={item.id} className="hover:bg-gray-50/50 transition-colors">
                            <td className="py-2 px-4">
                              <img
                                src={`${API_BASE}${item.thumbnailUrl}`}
                                alt="thumb"
                                className="w-9 h-9 rounded object-cover bg-gray-100 border border-gray-200"
                              />
                            </td>
                            <td className="py-2 px-4 font-mono text-gray-500">#{item.id}</td>
                            <td className="py-2 px-4 font-mono font-medium text-gray-700">{item.type}</td>
                            <td className="py-2 px-4 font-mono text-[11px]">
                              {item.aiStatus === 'DONE' ? (
                                <span className="text-emerald-700 flex items-center gap-1">
                                  <CheckCircle2 size={13} /> {t("READY")}
                                </span>
                              ) : item.aiStatus === 'PROCESSING' ? (
                                <span className="text-blue-600 flex items-center gap-1">
                                  <RefreshCw size={13} className="animate-spin" /> {t("PROCESSING")}
                                </span>
                              ) : item.aiStatus === 'FAILED' ? (
                                <span className="text-rose-600 flex items-center gap-1 font-semibold">
                                  <AlertCircle size={13} /> {t("FAILED")}
                                </span>
                              ) : (
                                <span className="text-amber-600 flex items-center gap-1">
                                  <Clock size={13} /> {t("QUEUED")}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-4 font-mono text-gray-600">
                              {item.aiRetries > 0 ? `${item.aiRetries}x` : '—'}
                            </td>
                            <td className="py-2 px-4 text-xs font-mono text-gray-500 max-w-xs truncate" title={item.aiError || ''}>
                              {item.aiError ? (
                                <span className="text-rose-600 font-sans">{item.aiError}</span>
                              ) : item.aiStatus === 'DONE' ? (
                                <span className="text-emerald-600 font-sans">{t("Ready for search")}</span>
                              ) : (
                                <span className="text-gray-400 font-sans">{t("Pending turn")}</span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : eventQueue && eventQueue.items.length === 0 ? (
                <div className="text-center py-10 text-gray-500 text-xs font-mono">
                  {t("No media uploaded to this event yet.")}
                </div>
              ) : null}
            </div>
          </div>
        )}

        {/* TAB 5: LEADS & DATA PESERTA */}
        {activeTab === 'leads' && (
          <div className="max-w-5xl mx-auto space-y-6">
            <div className="bg-white rounded-xl border border-[#223751]/10 p-6 shadow-sm">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-6 border-b border-[#223751]/10">
                <div className="flex items-center gap-3">
                  <div className="w-10 h-10 rounded-lg bg-[#5076AE]/10 text-[#5076AE] flex items-center justify-center">
                    <Users size={20} />
                  </div>
                  <div>
                    <h3 className="text-base font-serif font-medium text-[#223751]">
                      {t("Data Peserta & Leads Photobooth")}
                    </h3>
                    <p className="text-xs text-gray-500 font-sans">
                      {t("Data nama, WhatsApp, email, dan gender yang diisi peserta sebelum mengunduh foto.")}
                    </p>
                  </div>
                </div>

                <div className="flex items-center gap-3">
                  {/* Event Selector */}
                  <select
                    value={selectedLeadsEventId}
                    onChange={(e) => {
                      setSelectedLeadsEventId(e.target.value);
                      loadLeadsData(e.target.value);
                    }}
                    className="px-3 py-2 bg-gray-50 border border-gray-200 rounded text-xs font-sans text-gray-700 focus:outline-none focus:border-[#5076AE]"
                  >
                    {events.map((ev) => (
                      <option key={ev.id} value={ev.id}>
                        {ev.title}
                      </option>
                    ))}
                  </select>

                  {/* CSV Export Button */}
                  {selectedLeadsEventId && (
                    <a
                      href={`${API_BASE}/api/booth/leads/${selectedLeadsEventId}?format=csv`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2 bg-[#223751] hover:bg-[#1a2b40] text-white rounded text-xs font-mono uppercase tracking-wider flex items-center gap-2 transition-colors shadow-2xs"
                      title={t("Ekspor data peserta ke CSV")}
                    >
                      <Download size={13} />
                      <span className="hidden sm:inline">{t("Unduh CSV")}</span>
                    </a>
                  )}
                </div>
              </div>

              {/* Status Message */}
              {leadsError && (
                <div className="mt-4 p-3 rounded-lg bg-red-50 border border-red-200 text-red-600 text-xs flex items-center gap-2">
                  <AlertCircle size={15} />
                  <span>{leadsError}</span>
                </div>
              )}

              {/* Summary Metrics */}
              {leadsList.length > 0 && (
                <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 my-6">
                  <div className="p-4 rounded-lg bg-[#F3F7FC] border border-[#223751]/10">
                    <span className="text-[10px] font-mono text-gray-500 uppercase tracking-wider block">
                      Total Peserta Terdaftar
                    </span>
                    <span className="text-2xl font-black text-[#223751] mt-1 block">
                      {leadsList.length}
                    </span>
                  </div>
                  <div className="p-4 rounded-lg bg-[#F3F7FC] border border-[#223751]/10">
                    <span className="text-[10px] font-mono text-gray-500 uppercase tracking-wider block">
                      Laki-laki
                    </span>
                    <span className="text-2xl font-black text-[#5076AE] mt-1 block">
                      {leadsList.filter((l) => ['laki-laki', 'l', 'male'].includes(l.gender?.toLowerCase())).length}
                    </span>
                  </div>
                  <div className="p-4 rounded-lg bg-[#F3F7FC] border border-[#223751]/10">
                    <span className="text-[10px] font-mono text-gray-500 uppercase tracking-wider block">
                      Perempuan
                    </span>
                    <span className="text-2xl font-black text-rose-600 mt-1 block">
                      {leadsList.filter((l) => ['perempuan', 'p', 'female'].includes(l.gender?.toLowerCase())).length}
                    </span>
                  </div>
                  <div className="p-4 rounded-lg bg-[#F3F7FC] border border-[#223751]/10">
                    <span className="text-[10px] font-mono text-gray-500 uppercase tracking-wider block">
                      Tingkat Unduh
                    </span>
                    <span className="text-2xl font-black text-emerald-600 mt-1 block">
                      100%
                    </span>
                  </div>
                </div>
              )}

              {/* Leads Table */}
              {loadingLeads ? (
                <div className="text-center py-12">
                  <div className="w-8 h-8 border-3 border-[#5076AE] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                  <p className="text-xs font-mono text-gray-500">{t("Memuat data peserta…")}</p>
                </div>
              ) : leadsList.length > 0 ? (
                <div className="border border-gray-100 rounded-lg overflow-hidden mt-4">
                  <div className="overflow-x-auto">
                    <table className="w-full text-left text-xs font-sans">
                      <thead className="bg-gray-50 text-gray-500 uppercase text-[10px] tracking-wider border-b border-gray-200 font-mono">
                        <tr>
                          <th className="py-2.5 px-4">{t("Nama Lengkap")}</th>
                          <th className="py-2.5 px-4">{t("WhatsApp / HP")}</th>
                          <th className="py-2.5 px-4">{t("Email")}</th>
                          <th className="py-2.5 px-4">{t("Gender")}</th>
                          <th className="py-2.5 px-4">{t("Format & Gaya")}</th>
                          <th className="py-2.5 px-4">{t("Waktu Isi")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100">
                        {leadsList.map((lead, idx) => (
                          <tr key={idx} className="hover:bg-gray-50/50 transition-colors">
                            <td className="py-3 px-4 font-bold text-[#223751]">
                              {lead.name}
                            </td>
                            <td className="py-3 px-4 font-mono text-gray-700">
                              <a
                                href={`https://wa.me/${lead.phone.replace(/[^0-9]/g, '')}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-emerald-700 hover:underline flex items-center gap-1 font-semibold"
                                title="Kirim pesan WhatsApp"
                              >
                                <span>{lead.phone}</span>
                              </a>
                            </td>
                            <td className="py-3 px-4 text-gray-600">
                              <a href={`mailto:${lead.email}`} className="hover:underline">
                                {lead.email}
                              </a>
                            </td>
                            <td className="py-3 px-4 font-mono">
                              <span className={`px-2 py-0.5 rounded text-[10px] font-bold ${
                                ['perempuan', 'p', 'female'].includes(lead.gender?.toLowerCase())
                                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                                  : 'bg-blue-50 text-blue-700 border border-blue-200'
                              }`}>
                                {lead.gender}
                              </span>
                            </td>
                            <td className="py-3 px-4 font-mono text-[11px] text-gray-500">
                              <span className="font-semibold text-gray-700">{lead.layout}</span> · {lead.style}
                            </td>
                            <td className="py-3 px-4 text-[10px] font-mono text-gray-400">
                              {lead.submittedAt ? new Date(lead.submittedAt).toLocaleString('id-ID', { dateStyle: 'short', timeStyle: 'short' }) : '—'}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>
              ) : (
                <div className="text-center py-12 text-gray-400 text-xs font-mono">
                  {t("Belum ada data peserta yang tersimpan untuk event ini.")}
                </div>
              )}
            </div>
          </div>
        )}
      </div>

      {/* CREATE EVENT MODAL */}
      {showNewEventModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#223751]/15 max-w-lg w-full p-6 shadow-2xl relative">
            <button
              onClick={() => setShowNewEventModal(false)}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-600"
            >
              <X size={20} />
            </button>

            <h3 className="text-2xl font-serif font-light text-[#223751] mb-1">{t("Create event")}</h3>
            <p className="text-xs text-gray-500 font-sans mb-6">
              {t("Your event gets its own shareable link with a gallery and face matching.")}</p>

            <form onSubmit={handleCreateEvent} className="space-y-4 font-sans text-xs">
              <div>
                <label className="block font-mono uppercase tracking-wider text-gray-700 mb-1">
                  {t("Event name *")}</label>
                <input
                  type="text"
                  required
                  placeholder={t("e.g. K-Pop Dance Cover Championship 2026")}
                  value={newEventTitle}
                  onChange={(e) => setNewEventTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-[#223751]/20 rounded text-sm focus:outline-none focus:border-[#5076AE]"
                />
              </div>

              <div>
                <label className="block font-mono uppercase tracking-wider text-gray-700 mb-1">
                  {t("About the event")}</label>
                <textarea
                  rows={3}
                  placeholder={t("Tell guests about your event…")}
                  value={newEventDesc}
                  onChange={(e) => setNewEventDesc(e.target.value)}
                  className="w-full px-3 py-2 border border-[#223751]/20 rounded text-sm focus:outline-none focus:border-[#5076AE]"
                />
              </div>

              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="block font-mono uppercase tracking-wider text-gray-700 mb-1">
                    {t("Event date")}</label>
                  <input
                    type="date"
                    value={newEventDate}
                    onChange={(e) => setNewEventDate(e.target.value)}
                    className="w-full px-3 py-2 border border-[#223751]/20 rounded text-sm focus:outline-none focus:border-[#5076AE]"
                  />
                </div>
                <div>
                  <label className="block font-mono uppercase tracking-wider text-gray-700 mb-1">
                    {t("Venue")}</label>
                  <input
                    type="text"
                    placeholder={t("e.g. Ballroom Hall A, Jakarta")}
                    value={newEventLocation}
                    onChange={(e) => setNewEventLocation(e.target.value)}
                    className="w-full px-3 py-2 border border-[#223751]/20 rounded text-sm focus:outline-none focus:border-[#5076AE]"
                  />
                </div>
              </div>

              <div>
                <label className="block font-mono uppercase tracking-wider text-gray-700 mb-1">
                  {t("Collection (optional)")}</label>
                <select
                  value={newEventCollectionId}
                  onChange={(e) => setNewEventCollectionId(e.target.value)}
                  className="w-full px-3 py-2 border border-[#223751]/20 rounded text-sm focus:outline-none focus:border-[#5076AE]"
                >
                  <option value="">{t("No collection (standalone event)")}</option>
                  {collections.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.title}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="block font-mono uppercase tracking-wider text-gray-700 mb-1">
                  {t("Cover image URL (optional)")}</label>
                <input
                  type="text"
                  placeholder={t("https://… or an image path")}
                  value={newEventCover}
                  onChange={(e) => setNewEventCover(e.target.value)}
                  className="w-full px-3 py-2 border border-[#223751]/20 rounded text-sm focus:outline-none focus:border-[#5076AE]"
                />
              </div>

              <div>
                <label className="block font-mono uppercase tracking-wider text-gray-700 mb-1">
                  {t("Access mode & privacy")}</label>
                <div className="grid grid-cols-3 gap-2">
                  <button
                    type="button"
                    onClick={() => setNewEventAccessMode('PUBLIC')}
                    className={`p-2.5 rounded border text-left font-mono text-[11px] transition-all flex flex-col gap-0.5 ${
                      newEventAccessMode === 'PUBLIC'
                        ? 'border-[#5076AE] bg-[#5076AE]/10 text-[#223751] font-bold shadow-xs'
                        : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center gap-1 font-semibold">
                      <Globe size={12} className="text-[#5076AE]" />
                      <span>{t("Public")}</span>
                    </div>
                    <span className="text-[10px] text-gray-500 font-sans">{t("Listed in public gallery")}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setNewEventAccessMode('UNLISTED')}
                    className={`p-2.5 rounded border text-left font-mono text-[11px] transition-all flex flex-col gap-0.5 ${
                      newEventAccessMode === 'UNLISTED'
                        ? 'border-[#5076AE] bg-[#5076AE]/10 text-[#223751] font-bold shadow-xs'
                        : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center gap-1 font-semibold">
                      <Key size={12} className="text-amber-600" />
                      <span>{t("Unlisted")}</span>
                    </div>
                    <span className="text-[10px] text-gray-500 font-sans">{t("Hidden; link with key")}</span>
                  </button>

                  <button
                    type="button"
                    onClick={() => setNewEventAccessMode('INVITED_ONLY')}
                    className={`p-2.5 rounded border text-left font-mono text-[11px] transition-all flex flex-col gap-0.5 ${
                      newEventAccessMode === 'INVITED_ONLY'
                        ? 'border-[#5076AE] bg-[#5076AE]/10 text-[#223751] font-bold shadow-xs'
                        : 'border-gray-200 text-gray-600 hover:bg-gray-50'
                    }`}
                  >
                    <div className="flex items-center gap-1 font-semibold">
                      <Lock size={12} className="text-rose-600" />
                      <span>{t("Invited Only")}</span>
                    </div>
                    <span className="text-[10px] text-gray-500 font-sans">{t("Verified members only")}</span>
                  </button>
                </div>
              </div>

              <div className="pt-4 flex items-center justify-end gap-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setShowNewEventModal(false)}
                  className="px-4 py-2 border border-gray-200 rounded text-gray-600 hover:bg-gray-50 font-mono"
                >
                  {t("Cancel")}</button>
                <button
                  type="submit"
                  disabled={creatingEvent || !newEventTitle.trim()}
                  className="px-6 py-2 bg-[#223751] hover:bg-[#5076AE] disabled:bg-gray-300 text-white rounded font-mono uppercase tracking-wider"
                >
                  {creatingEvent ? t("Saving…") : t("Save event")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {showNewCollectionModal && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#223751]/15 max-w-lg w-full p-6 shadow-2xl relative">
            <button
              onClick={() => setShowNewCollectionModal(false)}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-600"
            >
              <X size={20} />
            </button>

            <h3 className="text-2xl font-serif font-light text-[#223751] mb-1">{t("Create collection")}</h3>
            <p className="text-xs text-gray-500 font-sans mb-6">
              {t("Bring related events together in one story, such as a music tour or annual series.")}</p>

            <form onSubmit={handleCreateCollection} className="space-y-4 font-sans text-xs">
              <div>
                <label className="block font-mono uppercase tracking-wider text-gray-700 mb-1">
                  {t("Collection title *")}</label>
                <input
                  type="text"
                  required
                  placeholder={t("e.g. CAM. Signature Festival Series 2026")}
                  value={newCollectionTitle}
                  onChange={(e) => setNewCollectionTitle(e.target.value)}
                  className="w-full px-3 py-2 border border-[#223751]/20 rounded text-sm focus:outline-none focus:border-[#5076AE]"
                />
              </div>

              <div>
                <label className="block font-mono uppercase tracking-wider text-gray-700 mb-1">
                  {t("About the collection")}</label>
                <textarea
                  rows={3}
                  placeholder={t("Tell the story behind this collection…")}
                  value={newCollectionDesc}
                  onChange={(e) => setNewCollectionDesc(e.target.value)}
                  className="w-full px-3 py-2 border border-[#223751]/20 rounded text-sm focus:outline-none focus:border-[#5076AE]"
                />
              </div>

              <div>
                <label className="block font-mono uppercase tracking-wider text-gray-700 mb-1">
                  {t("Cover image URL (optional)")}</label>
                <input
                  type="text"
                  placeholder={t("https://… or an image path")}
                  value={newCollectionCover}
                  onChange={(e) => setNewCollectionCover(e.target.value)}
                  className="w-full px-3 py-2 border border-[#223751]/20 rounded text-sm focus:outline-none focus:border-[#5076AE]"
                />
              </div>

              <div className="pt-4 flex items-center justify-end gap-3 border-t border-gray-100">
                <button
                  type="button"
                  onClick={() => setShowNewCollectionModal(false)}
                  className="px-4 py-2 border border-gray-200 rounded text-gray-600 hover:bg-gray-50 font-mono"
                >
                  {t("Cancel")}</button>
                <button
                  type="submit"
                  disabled={creatingCollection || !newCollectionTitle.trim()}
                  className="px-6 py-2 bg-[#223751] hover:bg-[#5076AE] disabled:bg-gray-300 text-white rounded font-mono uppercase tracking-wider"
                >
                  {creatingCollection ? t("Saving…") : t("Save collection")}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {invitingEvent && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white rounded-xl border border-[#223751]/15 max-w-2xl w-full p-6 shadow-2xl relative max-h-[90vh] overflow-y-auto">
            <button
              onClick={() => {
                setInvitingEvent(null);
                setCreatedInviteLink(null);
              }}
              className="absolute top-4 right-4 text-gray-400 hover:text-gray-600"
            >
              <X size={20} />
            </button>

            <div className="flex items-center gap-2 mb-1">
              <span className="editorial-caption text-[#5076AE] font-bold">
                {t("Event Access & Invitations")}
              </span>
              <span className={`px-2 py-0.5 rounded text-[10px] font-mono font-bold ${
                invitingEvent.accessMode === 'INVITED_ONLY'
                  ? 'bg-rose-50 text-rose-700 border border-rose-200'
                  : invitingEvent.accessMode === 'UNLISTED'
                  ? 'bg-amber-50 text-amber-700 border border-amber-200'
                  : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
              }`}>
                {invitingEvent.accessMode === 'INVITED_ONLY'
                  ? t("Invited Only")
                  : invitingEvent.accessMode === 'UNLISTED'
                  ? t("Unlisted")
                  : t("Public")}
              </span>
            </div>

            <h3 className="text-2xl font-serif font-light text-[#223751] mb-1">
              {invitingEvent.title}
            </h3>
            <p className="text-xs text-gray-500 font-sans mb-5">
              {invitingEvent.accessMode === 'INVITED_ONLY'
                ? t("This event is private. Only invited members with matching email accounts can access media and face search.")
                : invitingEvent.accessMode === 'UNLISTED'
                ? t("This event is unlisted. Anyone with the direct access link can view it, but it does not appear in public directories.")
                : t("This event is public and visible to everyone in the CAM. directory.")}
            </p>

            {/* If UNLISTED, show the direct access link */}
            {invitingEvent.accessMode === 'UNLISTED' && invitingEvent.accessKey && (
              <div className="mb-6 p-4 rounded-lg bg-amber-50/60 border border-amber-200">
                <div className="flex items-center justify-between mb-1.5">
                  <span className="text-xs font-bold text-amber-900 flex items-center gap-1.5">
                    <Key size={14} className="text-amber-700" />
                    {t("Unlisted Direct Access Link")}
                  </span>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    readOnly
                    value={typeof window !== 'undefined' ? `${window.location.origin}/events/${invitingEvent.slug}?accessKey=${invitingEvent.accessKey}` : ''}
                    className="flex-1 px-3 py-1.5 bg-white border border-amber-200 rounded text-xs font-mono text-gray-700 select-all"
                  />
                  <button
                    type="button"
                    onClick={() => {
                      if (typeof window !== 'undefined') {
                        navigator.clipboard.writeText(`${window.location.origin}/events/${invitingEvent.slug}?accessKey=${invitingEvent.accessKey}`);
                        setNotice({ text: t("Direct link copied to clipboard!") });
                      }
                    }}
                    className="px-3 py-1.5 bg-amber-700 hover:bg-amber-800 text-white rounded text-xs font-mono shrink-0"
                  >
                    {t("Copy link")}
                  </button>
                </div>
                <p className="text-[11px] text-amber-800/80 mt-1.5">
                  {t("Note: An unlisted link grants view access to the gallery, but does not grant organizer or member privileges.")}
                </p>
              </div>
            )}

            {/* SEND INVITATION FORM */}
            <div className="mb-6 p-4 rounded-lg bg-[#F3F7FC] border border-[#223751]/10">
              <h4 className="text-xs font-bold text-[#223751] uppercase tracking-wider mb-2 flex items-center gap-1.5">
                <Mail size={14} className="text-[#5076AE]" />
                {t("Invite member by email")}
              </h4>
              <form onSubmit={handleSendInvite} className="flex gap-2">
                <input
                  type="email"
                  required
                  placeholder="name@example.com"
                  value={inviteEmail}
                  onChange={(e) => setInviteEmail(e.target.value)}
                  className="flex-1 px-3 py-2 border border-[#223751]/20 rounded text-xs bg-white focus:outline-none focus:border-[#5076AE]"
                />
                <button
                  type="submit"
                  disabled={sendingInvite || !inviteEmail.trim()}
                  className="px-4 py-2 bg-[#223751] hover:bg-[#5076AE] disabled:bg-gray-300 text-white rounded text-xs font-mono uppercase tracking-wider shrink-0 flex items-center gap-1"
                >
                  <UserPlus size={13} />
                  <span>{sendingInvite ? t("Sending…") : t("Send Invite")}</span>
                </button>
              </form>

              {createdInviteLink && (
                <div className="mt-3 p-3 bg-white rounded border border-[#5076AE]/30 text-xs">
                  <div className="flex items-center justify-between font-bold text-[#223751] mb-1">
                    <span>{t("Invitation link generated:")}</span>
                    <button
                      type="button"
                      onClick={() => {
                        navigator.clipboard.writeText(createdInviteLink);
                        setNotice({ text: t("Invite link copied!") });
                      }}
                      className="text-[#5076AE] hover:underline font-mono text-[11px]"
                    >
                      {t("Copy")}
                    </button>
                  </div>
                  <div className="font-mono text-[11px] text-gray-600 break-all select-all bg-gray-50 p-1.5 rounded border border-gray-100">
                    {createdInviteLink}
                  </div>
                  <p className="text-[10px] text-gray-500 mt-1">
                    {t("The recipient must sign in with this exact email to accept the invitation.")}
                  </p>
                </div>
              )}
            </div>

            {/* PENDING INVITATIONS */}
            <div className="mb-6">
              <h4 className="text-xs font-bold text-[#223751] uppercase tracking-wider mb-2.5 flex items-center justify-between">
                <span>{t("Pending Invitations")}</span>
                <span className="text-gray-400 font-mono text-[11px]">
                  {invitationsList.filter(i => i.status === 'PENDING').length}
                </span>
              </h4>
              {invitationsList.filter(i => i.status === 'PENDING').length === 0 ? (
                <p className="text-xs text-gray-400 italic py-2">{t("No pending invitations.")}</p>
              ) : (
                <div className="space-y-1.5 max-h-40 overflow-y-auto">
                  {invitationsList.filter(i => i.status === 'PENDING').map((inv) => (
                    <div
                      key={inv.id}
                      className="flex items-center justify-between px-3 py-2 rounded border border-gray-100 bg-white text-xs"
                    >
                      <div>
                        <span className="font-medium text-gray-800">{inv.email}</span>
                        <div className="text-[10px] text-gray-400 font-mono">
                          {t("Expires:")} {new Date(inv.expiresAt).toLocaleDateString()}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => handleRevokeInvite(inv.id)}
                        className="px-2 py-1 text-rose-600 hover:bg-rose-50 rounded text-[11px] font-mono transition-colors"
                      >
                        {t("Revoke")}
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* MEMBERS LIST */}
            <div>
              <h4 className="text-xs font-bold text-[#223751] uppercase tracking-wider mb-2.5 flex items-center justify-between">
                <span>{t("Active Members")}</span>
                <span className="text-gray-400 font-mono text-[11px]">{membersList.length}</span>
              </h4>
              {membersList.length === 0 ? (
                <p className="text-xs text-gray-400 italic py-2">{t("No accepted members yet.")}</p>
              ) : (
                <div className="space-y-1.5 max-h-48 overflow-y-auto">
                  {membersList.map((mem) => (
                    <div
                      key={mem.id}
                      className="flex items-center justify-between px-3 py-2 rounded border border-gray-100 bg-white text-xs"
                    >
                      <div className="flex items-center gap-2">
                        <div className="w-6 h-6 rounded-full bg-[#5076AE]/10 text-[#5076AE] flex items-center justify-center font-bold text-[10px]">
                          {mem.user.name?.[0]?.toUpperCase() || mem.user.email[0].toUpperCase()}
                        </div>
                        <div>
                          <div className="font-medium text-gray-800">{mem.user.name || mem.user.email}</div>
                          <div className="text-[10px] text-gray-400 font-mono">{mem.user.email}</div>
                        </div>
                      </div>
                      <div className="flex items-center gap-2">
                        <span className="px-1.5 py-0.5 rounded text-[10px] font-mono bg-gray-100 text-gray-600">
                          {mem.role}
                        </span>
                        {mem.user.id !== invitingEvent.organizerId && (
                          <button
                            type="button"
                            onClick={() => handleRemoveMember(mem.user.id)}
                            className="p-1 text-gray-400 hover:text-rose-600 transition-colors"
                            title={t("Remove member")}
                          >
                            <UserMinus size={13} />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-4 mt-6 border-t border-gray-100 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setInvitingEvent(null);
                  setCreatedInviteLink(null);
                }}
                className="px-4 py-2 bg-gray-100 hover:bg-gray-200 rounded text-xs font-mono text-gray-700"
              >
                {t("Close")}
              </button>
            </div>
          </div>
        </div>
      )}

      {templateEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto border border-[#223751]/10">
            <div className="flex items-center justify-between pb-4 mb-4 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-[#5076AE]/10 text-[#5076AE] flex items-center justify-center">
                  <Palette size={18} />
                </div>
                <div>
                  <h3 className="font-serif font-bold text-lg text-[#223751]">
                    {t("Photobooth Template & Brand")}
                  </h3>
                  <p className="text-xs text-gray-500 font-mono">
                    {templateEvent.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setTemplateEvent(null)}
                className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100 transition-colors"
                aria-label={t("Close")}
              >
                <X size={18} />
              </button>
            </div>

            {templateMsg && (
              <div
                className={`p-3 rounded-lg text-xs font-mono mb-4 flex items-center justify-between ${
                  templateMsg.error
                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                }`}
              >
                <span>{templateMsg.text}</span>
                <button
                  type="button"
                  onClick={() => setTemplateMsg(null)}
                  className="underline ml-2"
                >
                  {t("Dismiss")}
                </button>
              </div>
            )}

            {loadingTemplate ? (
              <div className="py-12 flex flex-col items-center justify-center text-gray-400 gap-2">
                <RefreshCw size={24} className="animate-spin text-[#5076AE]" />
                <span className="text-xs font-mono">{t("Loading template configuration…")}</span>
              </div>
            ) : (
              <form onSubmit={handleSaveBoothTemplate} className="space-y-4">
                {/* 1. Layout & Style */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-mono uppercase text-gray-500 mb-1.5">
                      {t("Default Layout")}
                    </label>
                    <select
                      value={templateForm.layout}
                      onChange={(e) => setTemplateForm({ ...templateForm, layout: e.target.value })}
                      className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-mono text-[#223751] focus:outline-none focus:border-[#5076AE]"
                    >
                      <option value="4-cut">4-Cut Classic Strip (4 Takes)</option>
                      <option value="2-cut">2-Cut Duo Strip (2 Takes)</option>
                      <option value="polaroid">Polaroid Postcard (1 Take)</option>
                      <option value="grid-4">2x2 Square Grid (4 Takes)</option>
                      <option value="wide-3">Cinematic Wide (3 Takes)</option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-xs font-mono uppercase text-gray-500 mb-1.5">
                      {t("Base Frame Style")}
                    </label>
                    <select
                      value={templateForm.style}
                      onChange={(e) => setTemplateForm({ ...templateForm, style: e.target.value })}
                      className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-mono text-[#223751] focus:outline-none focus:border-[#5076AE]"
                    >
                      <option value="signature">CAM. Signature (Soft Blue)</option>
                      <option value="film">Seoul Noir Film</option>
                      <option value="ribbon">Ribbon Accent</option>
                      <option value="gingham">Picnic Gingham</option>
                      <option value="garden">Botanical Garden</option>
                      <option value="cherry">Cherry Blossom</option>
                      <option value="journal">Editorial Journal</option>
                      <option value="ticket">Event Admission Ticket</option>
                    </select>
                  </div>
                </div>

                {/* 2. Custom Brand Colors */}
                <div>
                  <label className="block text-xs font-mono uppercase text-gray-500 mb-1.5">
                    {t("Custom Palette (Optional Hex)")}
                  </label>
                  <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                    {[
                      { key: 'primaryColor', label: t('Primary') },
                      { key: 'backgroundColor', label: t('Background') },
                      { key: 'textColor', label: t('Text') },
                      { key: 'borderColor', label: t('Border') },
                    ].map((col) => (
                      <div key={col.key} className="p-2 bg-gray-50 border border-gray-200 rounded-lg">
                        <span className="block text-[10px] font-mono text-gray-500 mb-1">{col.label}</span>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="color"
                            value={(templateForm as any)[col.key] || '#5076AE'}
                            onChange={(e) =>
                              setTemplateForm({ ...templateForm, [col.key]: e.target.value })
                            }
                            className="w-6 h-6 rounded cursor-pointer border border-gray-300"
                          />
                          <input
                            type="text"
                            maxLength={7}
                            value={(templateForm as any)[col.key] || ''}
                            onChange={(e) =>
                              setTemplateForm({ ...templateForm, [col.key]: e.target.value })
                            }
                            placeholder="#5076AE"
                            className="w-full text-[11px] font-mono text-gray-700 bg-transparent focus:outline-none"
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </div>

                {/* 3. Branded Assets */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-mono uppercase text-gray-500 mb-1.5">
                      {t("Branded Logo URL")}
                    </label>
                    <input
                      type="url"
                      value={templateForm.logoUrl}
                      onChange={(e) => setTemplateForm({ ...templateForm, logoUrl: e.target.value })}
                      placeholder="https://.../brand-logo.png"
                      className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-mono text-[#223751] focus:outline-none focus:border-[#5076AE]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-mono uppercase text-gray-500 mb-1.5">
                      {t("Transparent PNG Overlay URL")}
                    </label>
                    <input
                      type="url"
                      value={templateForm.overlayUrl}
                      onChange={(e) => setTemplateForm({ ...templateForm, overlayUrl: e.target.value })}
                      placeholder="https://.../booth-frame-overlay.png"
                      className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-mono text-[#223751] focus:outline-none focus:border-[#5076AE]"
                    />
                  </div>
                </div>

                {/* 4. Custom Typography */}
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                  <div>
                    <label className="block text-xs font-mono uppercase text-gray-500 mb-1.5">
                      {t("Custom Masthead Title")}
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={templateForm.customTitle}
                      onChange={(e) => setTemplateForm({ ...templateForm, customTitle: e.target.value })}
                      placeholder={templateEvent.title}
                      className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-mono text-[#223751] focus:outline-none focus:border-[#5076AE]"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-mono uppercase text-gray-500 mb-1.5">
                      {t("Custom Subtitle / Tagline")}
                    </label>
                    <input
                      type="text"
                      maxLength={120}
                      value={templateForm.customSubtitle}
                      onChange={(e) => setTemplateForm({ ...templateForm, customSubtitle: e.target.value })}
                      placeholder="Capture at moment"
                      className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-mono text-[#223751] focus:outline-none focus:border-[#5076AE]"
                    />
                  </div>
                </div>

                {/* 5. Pose Guidance Prompts */}
                <div>
                  <label className="block text-xs font-mono uppercase text-gray-500 mb-1.5">
                    {t("Pose Guidance Prompts (Comma-separated)")}
                  </label>
                  <input
                    type="text"
                    value={templateForm.poseGuidanceText}
                    onChange={(e) => setTemplateForm({ ...templateForm, poseGuidanceText: e.target.value })}
                    placeholder="Warm smile, Peace sign, Candid laugh, Heart hands"
                    className="w-full px-3 py-2 bg-gray-50 border border-gray-200 rounded-lg text-xs font-mono text-[#223751] focus:outline-none focus:border-[#5076AE]"
                  />
                  <p className="text-[10px] text-gray-400 font-mono mt-1">
                    {t("These ideas will be displayed during participant capture countdown.")}
                  </p>
                </div>

                {/* Action Buttons */}
                <div className="pt-4 border-t border-gray-100 flex items-center justify-between">
                  <button
                    type="button"
                    onClick={handleResetBoothTemplate}
                    disabled={savingTemplate}
                    className="px-3 py-2 border border-gray-200 hover:bg-gray-50 text-gray-600 rounded-lg text-xs font-mono transition-colors"
                  >
                    {t("Reset to Default CAM.")}
                  </button>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setTemplateEvent(null)}
                      className="px-4 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg text-xs font-mono text-gray-700"
                    >
                      {t("Cancel")}
                    </button>
                    <button
                      type="submit"
                      disabled={savingTemplate}
                      className="px-5 py-2 bg-[#223751] hover:bg-[#5076AE] disabled:opacity-50 text-white rounded-lg text-xs font-mono font-bold flex items-center gap-2 transition-colors"
                    >
                      {savingTemplate && <RefreshCw size={13} className="animate-spin" />}
                      <span>{t("Save Template")}</span>
                    </button>
                  </div>
                </div>
              </form>
            )}
          </div>
        </div>
      )}

      {/* QR Claims Modal */}
      {claimsEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/50 backdrop-blur-xs">
          <div className="bg-white rounded-2xl max-w-2xl w-full p-6 shadow-2xl max-h-[90vh] overflow-y-auto border border-[#223751]/10">
            <div className="flex items-center justify-between pb-4 mb-4 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-amber-500/10 text-amber-700 flex items-center justify-center">
                  <QrCode size={18} />
                </div>
                <div>
                  <h3 className="font-serif font-bold text-lg text-[#223751]">
                    {t("QR Retrieval & Session Claims")}
                  </h3>
                  <p className="text-xs text-gray-500 font-mono">
                    {claimsEvent.title}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  setClaimsEvent(null);
                  setGeneratedClaimResult(null);
                }}
                className="p-1.5 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100 transition-colors"
                aria-label={t("Close")}
              >
                <X size={18} />
              </button>
            </div>

            {claimsMsg && (
              <div
                className={`p-3 rounded-lg text-xs font-mono mb-4 flex items-center justify-between ${
                  claimsMsg.error
                    ? 'bg-rose-50 text-rose-700 border border-rose-200'
                    : 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                }`}
              >
                <span>{claimsMsg.text}</span>
                <button
                  type="button"
                  onClick={() => setClaimsMsg(null)}
                  className="underline ml-2"
                >
                  {t("Dismiss")}
                </button>
              </div>
            )}

            {/* Generate Claim Token Form */}
            <div className="p-4 bg-gray-50 rounded-xl border border-gray-200 mb-6">
              <h4 className="text-xs font-mono font-bold uppercase text-[#223751] mb-2">
                {t("Generate New Claim QR Token")}
              </h4>
              <form onSubmit={handleGenerateClaim} className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                  <div>
                    <label className="block text-[11px] font-mono text-gray-500 mb-1">
                      {t("Claim Type")}
                    </label>
                    <select
                      value={claimTypeChoice}
                      onChange={(e) => setClaimTypeChoice(e.target.value as any)}
                      className="w-full px-3 py-2 bg-white border border-gray-200 rounded-lg text-xs font-mono text-[#223751] focus:outline-none focus:border-[#5076AE]"
                    >
                      <option value="OWNERSHIP_CLAIM">
                        {t("Ownership Claim (Single-use, transfers session to attendee)")}
                      </option>
                      <option value="BEARER_VIEW">
                        {t("Bearer Viewing Only (Allows photo download without ownership)")}
                      </option>
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-mono text-gray-500 mb-1">
                      {t("Expiry Duration")}
                    </label>
                    <select
                      value={claimExpiryHours}
                      onChange={(e) => setClaimExpiryHours(Number(e.target.value))}
                      className="w-full px-3 py-2 bg-white border border-gray-200 rounded-lg text-xs font-mono text-[#223751] focus:outline-none focus:border-[#5076AE]"
                    >
                      <option value="24">24 {t("Hours")}</option>
                      <option value="72">3 {t("Days")}</option>
                      <option value="168">7 {t("Days")}</option>
                      <option value="720">30 {t("Days (Max Retention)")}</option>
                    </select>
                  </div>
                </div>

                <div className="flex justify-end pt-1">
                  <button
                    type="submit"
                    disabled={generatingClaim}
                    className="px-4 py-2 bg-[#223751] hover:bg-[#5076AE] disabled:opacity-50 text-white rounded-lg text-xs font-mono font-bold flex items-center gap-1.5 transition-colors"
                  >
                    {generatingClaim ? <RefreshCw size={13} className="animate-spin" /> : <QrCode size={13} />}
                    <span>{t("Generate QR Token")}</span>
                  </button>
                </div>
              </form>

              {/* Generated QR Display */}
              {generatedClaimResult && (
                <div className="mt-4 pt-4 border-t border-gray-200 flex flex-col sm:flex-row items-center gap-4 bg-white p-3.5 rounded-lg border border-gray-200">
                  <div className="w-28 h-28 bg-gray-100 rounded-lg border border-gray-200 flex items-center justify-center p-1 shrink-0 overflow-hidden">
                    <img
                      src={`https://api.qrserver.com/v1/create-qr-code/?size=150x150&data=${encodeURIComponent(
                        typeof window !== 'undefined'
                          ? `${window.location.origin}${generatedClaimResult.claimUrl}`
                          : generatedClaimResult.claimUrl
                      )}`}
                      alt="Claim QR Code"
                      className="w-full h-full object-contain"
                    />
                  </div>
                  <div className="flex-1 w-full space-y-2">
                    <span className="editorial-caption text-xs font-bold text-[#223751] block">
                      {t("Claim URL for Attendee Strip or Kiosk")}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <input
                        type="text"
                        readOnly
                        value={
                          typeof window !== 'undefined'
                            ? `${window.location.origin}${generatedClaimResult.claimUrl}`
                            : generatedClaimResult.claimUrl
                        }
                        className="flex-1 px-2.5 py-1.5 bg-gray-50 border border-gray-200 rounded text-xs font-mono text-gray-700"
                      />
                      <button
                        type="button"
                        onClick={() => {
                          const url =
                            typeof window !== 'undefined'
                              ? `${window.location.origin}${generatedClaimResult.claimUrl}`
                              : generatedClaimResult.claimUrl;
                          navigator.clipboard.writeText(url);
                          setClaimsMsg({ text: t('Claim URL copied to clipboard!') });
                        }}
                        className="px-3 py-1.5 bg-gray-100 hover:bg-gray-200 text-[#223751] rounded text-xs font-mono font-bold shrink-0"
                      >
                        {t("Copy")}
                      </button>
                    </div>
                    <p className="text-[10px] text-gray-400 font-mono">
                      {t("Expires on")}: {new Date(generatedClaimResult.expiresAt).toLocaleString()}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Claims History */}
            <div>
              <h4 className="text-xs font-mono font-bold uppercase text-[#223751] mb-2 flex items-center justify-between">
                <span>{t("Recent Session Claims")} ({claimsList.length})</span>
                {loadingClaims && <RefreshCw size={12} className="animate-spin text-[#5076AE]" />}
              </h4>

              {claimsList.length === 0 ? (
                <div className="py-6 text-center text-xs text-gray-400 font-mono bg-gray-50 rounded-lg">
                  {t("No claims generated for this event yet.")}
                </div>
              ) : (
                <div className="space-y-2 max-h-48 overflow-y-auto pr-1">
                  {claimsList.map((c) => (
                    <div
                      key={c.id}
                      className="p-2.5 bg-white border border-gray-200 rounded-lg flex items-center justify-between text-xs font-mono"
                    >
                      <div>
                        <div className="flex items-center gap-1.5 mb-0.5">
                          <span
                            className={`px-1.5 py-0.2 rounded text-[10px] font-bold ${
                              c.status === 'CLAIMED'
                                ? 'bg-emerald-100 text-emerald-800'
                                : c.status === 'ACTIVE'
                                ? 'bg-blue-100 text-blue-800'
                                : c.status === 'REVOKED'
                                ? 'bg-rose-100 text-rose-800'
                                : 'bg-gray-100 text-gray-600'
                            }`}
                          >
                            {c.status}
                          </span>
                          <span className="text-[11px] text-gray-500 font-bold">{c.claimType}</span>
                        </div>
                        <p className="text-[10px] text-gray-400">
                          {c.claimedByUser ? `${t("Claimed by")}: ${c.claimedByUser.email}` : `${t("Expires")}: ${new Date(c.expiresAt).toLocaleDateString()}`}
                        </p>
                      </div>

                      {c.status === 'ACTIVE' && (
                        <button
                          type="button"
                          onClick={() => handleRevokeClaim(c.id)}
                          className="px-2 py-1 text-rose-600 hover:bg-rose-50 rounded text-[11px] font-bold transition-colors"
                        >
                          {t("Revoke")}
                        </button>
                      )}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="pt-4 mt-6 border-t border-gray-100 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  setClaimsEvent(null);
                  setGeneratedClaimResult(null);
                }}
                className="px-4 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg text-xs font-mono text-gray-700"
              >
                {t("Close")}
              </button>
            </div>
          </div>
        </div>
      )}
      {/* Event Analytics Modal */}
      {analyticsEvent && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/60 backdrop-blur-sm p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-3xl w-full p-6 shadow-2xl my-8 max-h-[90vh] overflow-y-auto text-[#223751]">
            <div className="flex items-center justify-between pb-4 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <div className="w-8 h-8 rounded-lg bg-[#5076AE]/10 flex items-center justify-center text-[#5076AE]">
                  <BarChart3 size={18} />
                </div>
                <div>
                  <h3 className="font-semibold text-base">{t("Event Analytics")}</h3>
                  <p className="text-xs text-gray-500">{analyticsEvent.title}</p>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {analyticsData && (
                  <a
                    href={`${API_BASE}/api/events/${encodeURIComponent(analyticsEvent.slug)}/analytics?format=csv`}
                    download={`${analyticsEvent.slug}-analytics.csv`}
                    className="px-2.5 py-1 text-xs border border-[#223751]/20 hover:bg-gray-50 rounded flex items-center gap-1 transition-colors"
                    title={t("Export CSV Report")}
                  >
                    <Download size={12} />
                    <span className="hidden sm:inline">{t("Export CSV")}</span>
                  </a>
                )}
                <button
                  onClick={() => setAnalyticsEvent(null)}
                  className="p-1 hover:bg-gray-100 rounded-lg text-gray-400 hover:text-gray-600 transition-colors"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {loadingAnalytics && (
              <div className="py-12 flex flex-col items-center justify-center gap-3 text-xs text-gray-500 font-mono">
                <RefreshCw size={20} className="animate-spin text-[#5076AE]" />
                <span>{t("Loading aggregated analytics…")}</span>
              </div>
            )}

            {analyticsError && (
              <div className="my-6 p-4 rounded-xl bg-rose-50 border border-rose-200 text-xs text-rose-700 flex items-center gap-2">
                <AlertCircle size={16} />
                <span>{analyticsError}</span>
              </div>
            )}

            {analyticsData && (
              <div className="space-y-6 pt-4">
                {/* Metric Cards Grid */}
                <div className="grid grid-cols-2 sm:grid-cols-3 gap-3">
                  {/* Visits */}
                  <div className="p-3.5 rounded-xl bg-[#F3F7FC] border border-[#223751]/10">
                    <div className="flex items-center justify-between text-gray-500 text-xs mb-1">
                      <span>{t("Gallery Visits")}</span>
                      <Eye size={13} className="text-[#5076AE]" />
                    </div>
                    <div className="text-xl font-bold text-[#223751]">
                      {analyticsData.summary.visits.total}
                    </div>
                    <div className="text-[10px] text-gray-500 font-mono mt-0.5">
                      {analyticsData.summary.visits.today} {t("today")}
                    </div>
                  </div>

                  {/* Face Searches */}
                  <div className="p-3.5 rounded-xl bg-[#F3F7FC] border border-[#223751]/10">
                    <div className="flex items-center justify-between text-gray-500 text-xs mb-1">
                      <span>{t("Face Searches")}</span>
                      <Sparkles size={13} className="text-[#5076AE]" />
                    </div>
                    <div className="text-xl font-bold text-[#223751]">
                      {analyticsData.summary.searches.attempts}
                    </div>
                    <div className="text-[10px] text-gray-500 font-mono mt-0.5">
                      {analyticsData.summary.searches.matches} {t("matched")} ({analyticsData.summary.searches.completionRate}%)
                    </div>
                  </div>

                  {/* Downloads */}
                  <div className="p-3.5 rounded-xl bg-[#F3F7FC] border border-[#223751]/10">
                    <div className="flex items-center justify-between text-gray-500 text-xs mb-1">
                      <span>{t("Downloads")}</span>
                      <Download size={13} className="text-[#5076AE]" />
                    </div>
                    <div className="text-xl font-bold text-[#223751]">
                      {analyticsData.summary.downloads.total}
                    </div>
                    <div className="text-[10px] text-gray-500 font-mono mt-0.5">
                      {t("Photos & ZIP exports")}
                    </div>
                  </div>

                  {/* Photobooth Sessions */}
                  <div className="p-3.5 rounded-xl bg-[#F3F7FC] border border-[#223751]/10">
                    <div className="flex items-center justify-between text-gray-500 text-xs mb-1">
                      <span>{t("Booth Sessions")}</span>
                      <Camera size={13} className="text-[#5076AE]" />
                    </div>
                    <div className="text-xl font-bold text-[#223751]">
                      {analyticsData.summary.booth.completedSessions}
                    </div>
                    <div className="text-[10px] text-gray-500 font-mono mt-0.5">
                      {t("Completed strips")}
                    </div>
                  </div>

                  {/* Match Confirmations */}
                  <div className="p-3.5 rounded-xl bg-[#F3F7FC] border border-[#223751]/10">
                    <div className="flex items-center justify-between text-gray-500 text-xs mb-1">
                      <span>{t("Match Feedback")}</span>
                      <ShieldCheck size={13} className="text-[#5076AE]" />
                    </div>
                    <div className="text-xl font-bold text-[#223751]">
                      {analyticsData.summary.feedback.confirmationRate}%
                    </div>
                    <div className="text-[10px] text-gray-500 font-mono mt-0.5">
                      {analyticsData.summary.feedback.confirmed} / {analyticsData.summary.feedback.total} {t("confirmed")}
                    </div>
                  </div>

                  {/* QR Claims */}
                  <div className="p-3.5 rounded-xl bg-[#F3F7FC] border border-[#223751]/10">
                    <div className="flex items-center justify-between text-gray-500 text-xs mb-1">
                      <span>{t("Session Claims")}</span>
                      <QrCode size={13} className="text-[#5076AE]" />
                    </div>
                    <div className="text-xl font-bold text-[#223751]">
                      {analyticsData.summary.claims.claimed}
                    </div>
                    <div className="text-[10px] text-gray-500 font-mono mt-0.5">
                      {analyticsData.summary.claims.active} {t("active tokens")}
                    </div>
                  </div>
                </div>

                {/* Daily Activity Breakdown Table */}
                <div>
                  <h4 className="text-xs font-semibold text-[#223751] mb-2 uppercase tracking-wider font-mono">
                    {t("Daily Trends (Past 14 Days)")}
                  </h4>
                  <div className="border border-gray-100 rounded-xl overflow-hidden text-xs">
                    <table className="w-full text-left">
                      <thead className="bg-gray-50 border-b border-gray-100 text-[11px] font-mono text-gray-500">
                        <tr>
                          <th className="py-2 px-3">{t("Date")}</th>
                          <th className="py-2 px-3">{t("Visits")}</th>
                          <th className="py-2 px-3">{t("Searches")}</th>
                          <th className="py-2 px-3">{t("Matches")}</th>
                          <th className="py-2 px-3">{t("Downloads")}</th>
                          <th className="py-2 px-3">{t("Booth")}</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-gray-100 font-mono text-[11px]">
                        {analyticsData.dailyTrends.map((d) => (
                          <tr key={d.date} className="hover:bg-gray-50/50">
                            <td className="py-1.5 px-3 font-sans text-gray-700">{d.date}</td>
                            <td className="py-1.5 px-3 text-[#223751]">{d.visits}</td>
                            <td className="py-1.5 px-3 text-[#223751]">{d.searches}</td>
                            <td className="py-1.5 px-3 text-[#223751]">{d.matches}</td>
                            <td className="py-1.5 px-3 text-[#223751]">{d.downloads}</td>
                            <td className="py-1.5 px-3 text-[#223751]">{d.boothSessions}</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </div>

                {/* Privacy & Governance Guarantee Notice */}
                <div className="p-3.5 rounded-xl bg-blue-50/70 border border-blue-200/60 text-xs text-[#223751] space-y-1">
                  <div className="font-semibold flex items-center gap-1.5 text-[#5076AE]">
                    <ShieldCheck size={14} />
                    <span>{t("Privacy-First Aggregated Telemetry")}</span>
                  </div>
                  <p className="text-gray-600 leading-relaxed text-[11px]">
                    {analyticsData.definitions.privacyNote}
                  </p>
                </div>
              </div>
            )}

            <div className="pt-4 mt-6 border-t border-gray-100 flex justify-end">
              <button
                type="button"
                onClick={() => setAnalyticsEvent(null)}
                className="px-4 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg text-xs font-mono text-gray-700"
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

      {/* Photobooth / Selfie Modal */}
      {showSelfieModal && user && (
        <CamBoothModal
          isOpen={showSelfieModal}
          onClose={() => setShowSelfieModal(false)}
          user={user}
          onSuccess={() => {
            const current = getAuthUser();
            if (current) setUser(current);
            setShowSelfieModal(false);
          }}
        />
      )}
    </main>
  );
}
