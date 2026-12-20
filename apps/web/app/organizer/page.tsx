'use client';
import { useLanguage } from '../../components/LanguageProvider';
import { useConfirmation } from '../../components/ConfirmationDialog';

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
  FolderArchive,
  FolderOpen,
  Folder,
  History,
  Printer,
  Play,
  Video,
  Trash2,
  Edit3,
  Filter,
  Search,
  Film,
  Copy,
  CheckCircle,
  HardDrive,
} from 'lucide-react';
import Navbar from '../../components/Navbar';
import UserAuthModal from '../../components/UserAuthModal';
import CamBoothModal from '../../components/CamBoothModal';
import DriveFolderImportCard from '../../components/admin/DriveFolderImportCard';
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
  getBoothHistory,
  recordPrintJob,
  updateEvent,
  deleteMedia,
  getEventMedia,
  BoothSessionHistoryItem,
  MediaItem,
  triggerGDriveSync,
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
  const { confirm: confirmModal } = useConfirmation();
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

  // Active view tab: 'events' | 'history' | 'collections' | 'upload' | 'queue' | 'leads'
  const [activeTab, setActiveTab] = useState<'events' | 'history' | 'collections' | 'upload' | 'queue' | 'leads'>(
    preselectedEventSlug ? 'upload' : 'events'
  );

  // Booth History state
  const [boothHistory, setBoothHistory] = useState<BoothSessionHistoryItem[]>([]);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [historyError, setHistoryError] = useState<string | null>(null);
  const [historyFilterEvent, setHistoryFilterEvent] = useState<string>('all');
  const [historyFilterStatus, setHistoryFilterStatus] = useState<'all' | 'unlocked' | 'locked'>('all');
  const [historySearch, setHistorySearch] = useState<string>('');
  const [historyViewMode, setHistoryViewMode] = useState<'grid' | 'table'>('grid');
  const [selectedSessionPreview, setSelectedSessionPreview] = useState<BoothSessionHistoryItem | null>(null);
  const [previewActiveTab, setPreviewActiveTab] = useState<'strip' | 'video' | 'gif' | 'takes' | 'folder'>('strip');
  const [reprintingSessionId, setReprintingSessionId] = useState<string | null>(null);
  const [reprintMessage, setReprintMessage] = useState<{ id: string; text: string; error?: boolean } | null>(null);
  const [copiedTokenSessionId, setCopiedTokenSessionId] = useState<string | null>(null);

  const loadHistoryData = async () => {
    setLoadingHistory(true);
    setHistoryError(null);
    try {
      const data = await getBoothHistory();
      setBoothHistory(data || []);
    } catch (err: any) {
      setHistoryError(err.message || 'Gagal memuat riwayat photobooth.');
    } finally {
      setLoadingHistory(false);
    }
  };

  useEffect(() => {
    if (activeTab === 'history') {
      loadHistoryData();
    }
  }, [activeTab]);

  const handleRecordReprint = async (sessionId: string) => {
    setReprintingSessionId(sessionId);
    setReprintMessage(null);
    try {
      await recordPrintJob(sessionId, 1);
      setBoothHistory(prev =>
        prev.map(s => (s.sessionId === sessionId ? { ...s, printCount: (s.printCount || 0) + 1 } : s))
      );
      if (selectedSessionPreview && selectedSessionPreview.sessionId === sessionId) {
        setSelectedSessionPreview(prev => (prev ? { ...prev, printCount: (prev.printCount || 0) + 1 } : null));
      }
      setReprintMessage({ id: sessionId, text: 'Cetak ulang berhasil dicatat (+1)!' });
    } catch (err: any) {
      setReprintMessage({ id: sessionId, text: err.message || 'Gagal mencatat cetak ulang.', error: true });
    } finally {
      setReprintingSessionId(null);
    }
  };

  // Edit Event state
  const [editingEvent, setEditingEvent] = useState<EventItem | null>(null);
  const [editEventForm, setEditEventForm] = useState({
    title: '',
    description: '',
    location: '',
    date: '',
    coverUrl: '',
    accessMode: 'PUBLIC' as 'PUBLIC' | 'UNLISTED' | 'INVITED_ONLY',
  });
  const [savingEditEvent, setSavingEditEvent] = useState(false);
  const [editEventError, setEditEventError] = useState<string | null>(null);

  const openEditEventModal = (ev: EventItem) => {
    setEditingEvent(ev);
    setEditEventError(null);
    setEditEventForm({
      title: ev.title,
      description: ev.description || '',
      location: ev.location || '',
      date: ev.date ? new Date(ev.date).toISOString().slice(0, 10) : '',
      coverUrl: ev.coverUrl || '',
      accessMode: ev.accessMode || 'PUBLIC',
    });
  };

  const handleSaveEditEvent = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!editingEvent) return;
    setSavingEditEvent(true);
    setEditEventError(null);
    try {
      const updated = await updateEvent(editingEvent.slug, {
        title: editEventForm.title,
        description: editEventForm.description,
        location: editEventForm.location,
        date: editEventForm.date ? new Date(editEventForm.date).toISOString() : undefined,
        coverUrl: editEventForm.coverUrl || undefined,
        accessMode: editEventForm.accessMode,
      });
      setEvents(prev => prev.map(ev => (ev.id === editingEvent.id ? { ...ev, ...updated } : ev)));
      setEditingEvent(null);
      setNotice({ text: 'Acara berhasil diperbarui!', error: false });
    } catch (err: any) {
      setEditEventError(err.message || 'Gagal memperbarui acara.');
    } finally {
      setSavingEditEvent(false);
    }
  };

  // Manage Event Media state
  const [managingMediaEvent, setManagingMediaEvent] = useState<EventItem | null>(null);
  const [eventMediaList, setEventMediaList] = useState<MediaItem[]>([]);
  const [loadingEventMedia, setLoadingEventMedia] = useState(false);
  const [deletingMediaId, setDeletingMediaId] = useState<number | null>(null);
  const [settingCoverMediaId, setSettingCoverMediaId] = useState<number | null>(null);
  const [eventMediaMessage, setEventMediaMessage] = useState<{ text: string; error?: boolean } | null>(null);

  const openManageMediaModal = async (ev: EventItem) => {
    setManagingMediaEvent(ev);
    setEventMediaMessage(null);
    setLoadingEventMedia(true);
    try {
      const res = await getEventMedia(ev.slug, 1, 100);
      setEventMediaList(res.items || []);
    } catch (err: any) {
      setEventMediaMessage({ text: err.message || 'Gagal memuat foto event.', error: true });
    } finally {
      setLoadingEventMedia(false);
    }
  };

  const handleDeleteMedia = async (mediaId: number) => {
    const ok = await confirmModal({
      title: 'Hapus Media',
      description: 'Apakah Anda yakin ingin menghapus foto ini secara permanen?',
      danger: true,
      confirmLabel: 'Hapus Permanen',
      cancelLabel: 'Batal',
    });
    if (!ok) return;
    setDeletingMediaId(mediaId);
    try {
      await deleteMedia(mediaId);
      setEventMediaList(prev => prev.filter(m => m.id !== mediaId));
      if (managingMediaEvent) {
        setEvents(prev =>
          prev.map(ev =>
            ev.id === managingMediaEvent.id ? { ...ev, mediaCount: Math.max(0, (ev.mediaCount || 1) - 1) } : ev
          )
        );
      }
      setEventMediaMessage({ text: 'Foto berhasil dihapus.', error: false });
    } catch (err: any) {
      setEventMediaMessage({ text: err.message || 'Gagal menghapus foto.', error: true });
    } finally {
      setDeletingMediaId(null);
    }
  };

  const handleSetCoverPhoto = async (mediaUrl: string, mediaId: number) => {
    if (!managingMediaEvent) return;
    setSettingCoverMediaId(mediaId);
    try {
      const updated = await updateEvent(managingMediaEvent.slug, { coverUrl: mediaUrl });
      setEvents(prev =>
        prev.map(ev =>
          ev.id === managingMediaEvent.id ? { ...ev, coverUrl: updated.coverUrl || mediaUrl } : ev
        )
      );
      setManagingMediaEvent(prev => (prev ? { ...prev, coverUrl: updated.coverUrl || mediaUrl } : null));
      setEventMediaMessage({ text: 'Cover acara berhasil diperbarui!', error: false });
    } catch (err: any) {
      setEventMediaMessage({ text: err.message || 'Gagal mengatur cover acara.', error: true });
    } finally {
      setSettingCoverMediaId(null);
    }
  };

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
  const [syncingQueueDrive, setSyncingQueueDrive] = useState(false);
  const [queueDriveMsg, setQueueDriveMsg] = useState<{ ok: boolean; text: string } | null>(null);

  const handleSyncQueueDrive = async () => {
    if (!queueEventSlug) return;
    setSyncingQueueDrive(true);
    setQueueDriveMsg(null);
    try {
      const res = await triggerGDriveSync(queueEventSlug);
      setQueueDriveMsg({
        ok: true,
        text: `Sinkronisasi Google Drive dijalankan (${res.result?.immediateBatch?.uploaded || 0} terunggah langsung, ${res.gdrive.counts.pending} dalam antrean).`,
      });
      await loadQueueData(queueEventSlug, true);
    } catch (err: any) {
      setQueueDriveMsg({
        ok: false,
        text: err?.message || 'Gagal menjalankan sinkronisasi Google Drive.',
      });
    } finally {
      setSyncingQueueDrive(false);
    }
  };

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
    Promise.all([getEvents(), getCollections(), getBoothHistory().catch(() => [])])
      .then(([evs, cols, history]) => {
        setEvents(evs);
        setCollections(cols);
        setBoothHistory(history || []);
        if (evs.length > 0 && (!selectedUploadEventSlug || !evs.some((ev) => ev.slug === selectedUploadEventSlug))) {
          setSelectedUploadEventSlug(evs[0].slug);
        }
        if (evs.length > 0 && (!queueEventSlug || !evs.some((ev) => ev.slug === queueEventSlug))) {
          setQueueEventSlug(evs[0].slug);
        }
      })
      .catch(() => setNotice({text: t('We could not load this page.'), error: true}))
      .finally(() => setLoading(false));
  };

  const loadQueueData = async (slug: string, isSilent = false) => {
    if (!slug) return;
    if (!isSilent) setLoadingQueue(true);
    try {
      const q = await getEventQueue(slug);
      setEventQueue(q);
    } catch (e: any) {
      console.warn('Could not load event queue:', e);
    } finally {
      if (!isSilent) setLoadingQueue(false);
    }
  };

  const getAuthedMediaUrl = (url: string | null | undefined) => {
    if (!url) return '';
    const base = url.startsWith('http') ? url : `${API_BASE}${url}`;
    const token = getAuthToken();
    if (!token) return base;
    return base.includes('?')
      ? `${base}&auth_token=${encodeURIComponent(token)}`
      : `${base}?auth_token=${encodeURIComponent(token)}`;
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
        loadQueueData(queueEventSlug, true);
      }, 4000);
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
    e.target.value = '';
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

  const filteredHistory = boothHistory.filter((s) => {
    if (historyFilterEvent !== 'all' && s.event?.id !== historyFilterEvent && s.event?.slug !== historyFilterEvent) {
      return false;
    }
    if (historyFilterStatus === 'unlocked' && !s.isUnlocked) {
      return false;
    }
    if (historyFilterStatus === 'locked' && s.isUnlocked) {
      return false;
    }
    if (historySearch.trim()) {
      const q = historySearch.toLowerCase().trim();
      const matchSession = s.sessionId?.toLowerCase().includes(q);
      const matchLeadName = s.lead?.name?.toLowerCase().includes(q);
      const matchLeadPhone = s.lead?.phone?.includes(q);
      const matchEvent = s.event?.title?.toLowerCase().includes(q);
      if (!matchSession && !matchLeadName && !matchLeadPhone && !matchEvent) {
        return false;
      }
    }
    return true;
  });

  const exportHistoryCSV = () => {
    if (!filteredHistory.length) return;
    const headers = [
      'Session ID',
      'Acara',
      'Waktu Dibuat',
      'Mode',
      'Layout',
      'Filter Tone',
      'Status Klaim',
      'Nama Peserta',
      'No WhatsApp',
      'Email',
      'Gender',
      'Jumlah Cetak',
      'URL Strip',
      'URL Video',
    ];
    const rows = filteredHistory.map((s) => [
      `"${s.sessionId}"`,
      `"${s.event?.title || ''}"`,
      `"${new Date(s.createdAt).toLocaleString('id-ID')}"`,
      `"${s.mode}"`,
      `"${s.layout}"`,
      `"${s.filterType || 'normal'}"`,
      `"${s.isUnlocked ? 'Terklaim' : 'Belum Diklaim'}"`,
      `"${s.lead?.name || ''}"`,
      `"${s.lead?.phone || ''}"`,
      `"${s.lead?.email || ''}"`,
      `"${s.lead?.gender || ''}"`,
      `"${s.printCount || 0}"`,
      `"${s.stripUrl ? `${API_BASE}${s.stripUrl}` : ''}"`,
      `"${s.videoUrl ? `${API_BASE}${s.videoUrl}` : ''}"`,
    ]);
    const csvContent =
      'data:text/csv;charset=utf-8,\uFEFF' + [headers.join(','), ...rows.map((r) => r.join(','))].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `cam_photobooth_history_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  return (
    <main className="min-h-screen bg-[#FAF4E6] text-[#1D304D] font-sans pb-24">
      <Navbar user={user} onOpenAuth={() => setShowAuthModal(true)} onOpenSelfie={handleOpenBooth} />

      {notice && <div className="cam-inline-notice studio-container" role={notice.error ? 'alert' : 'status'}><p>{notice.text}</p><button type="button" className="cam-icon-button" onClick={() => setNotice(null)} aria-label={t('Close modal')}><X size={16}/></button></div>}
      {/* Header Banner */}
      <section className="max-w-7xl mx-auto px-4 sm:px-6 pt-6 sm:pt-8">
        <div className="bg-[#FFFDF8] rounded-3xl border border-[#1D304D]/14 overflow-hidden shadow-[0_18px_40px_-22px_rgba(29,48,77,0.16)]">
          <div className="pp-gigi-balang pp-gigi-balang-sm" aria-hidden="true" />
          <div className="p-6 sm:p-8">
          <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-5">
            <div>
              <div className="flex flex-wrap items-center gap-2 mb-2">
                <span className="text-[11px] font-bold uppercase tracking-[0.14em] text-[#D12730]">
                  {t("Organiser studio")}</span>
                {(user?.role === 'ORGANIZER' || user?.role === 'ADMIN') ? (
                  <span className="px-2.5 py-0.5 bg-emerald-50 text-emerald-800 border border-emerald-200 rounded-md text-[11px] font-semibold flex items-center gap-1">
                    <ShieldCheck size={12} /> {t("Organiser account")}</span>
                ) : (
                  <span className="px-2.5 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 rounded-md text-[11px] font-semibold">
                    {t("Guest mode")}</span>
                )}
              </div>
              <h1 className="font-display text-2xl sm:text-4xl font-extrabold tracking-tight text-[#1D304D]">
                {language === 'id' ? 'Studio Acara & Dokumentasi' : t("A home for every event")}</h1>
              <p className="text-sm text-[#52647D] mt-1.5 max-w-2xl leading-relaxed">
                {t("Create an event, gather it into a collection, share its link, and upload memories for your guests.")}</p>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {user?.role === 'ADMIN' && (
                <Link href="/portal" className="px-4 py-2.5 border border-[#1D304D]/16 bg-white hover:bg-[#FAF4E6] rounded-xl text-xs font-semibold text-[#1D304D] transition-colors">
                  {language === 'id' ? 'Dashboard Admin' : 'Admin Dashboard'}
                </Link>
              )}
              <button
                type="button"
                onClick={() => setShowNewEventModal(true)}
                className="px-5 py-2.5 bg-[#D12730] hover:bg-[#9d1b30] text-[#FFFDF8] rounded-xl text-xs sm:text-sm font-semibold flex items-center gap-2 shadow-[0_6px_16px_-8px_rgba(184,33,58,0.5)] transition-colors cursor-pointer"
              >
                <Plus size={15} />
                <span>{t("Create event")}</span>
              </button>
            </div>
          </div>

          {/* Quick Metrics */}
          <div className="mt-6 pt-5 border-t border-[#1D304D]/10 grid grid-cols-2 sm:grid-cols-3 md:grid-cols-5 gap-3.5 text-xs">
            <div className="p-3.5 rounded-xl bg-[#FAF4E6] border border-[#1D304D]/10">
              <span className="text-[#52647D] font-mono uppercase tracking-wider block text-[10px]">{t("Events")}</span>
              <span className="font-display text-2xl font-extrabold text-[#1D304D]">{events.length}</span>
            </div>
            <div className="p-3.5 rounded-xl bg-[#FAF4E6] border border-[#1D304D]/10">
              <span className="text-[#52647D] font-mono uppercase tracking-wider block text-[10px]">{t("Collections")}</span>
              <span className="font-display text-2xl font-extrabold text-[#1D304D]">{collections.length}</span>
            </div>
            <div className="p-3.5 rounded-xl bg-[#FAF4E6] border border-[#1D304D]/10">
              <span className="text-[#52647D] font-mono uppercase tracking-wider block text-[10px]">{t("Photos & videos managed")}</span>
              <span className="font-display text-2xl font-extrabold text-[#1D304D]">
                {events.reduce((acc, ev) => acc + (ev.mediaCount || 0), 0)}
              </span>
            </div>
            <div className="p-3.5 rounded-xl bg-[#FAF4E6] border border-[#1D304D]/10">
              <span className="text-[#52647D] font-mono uppercase tracking-wider block text-[10px]">{t("Sesi Photobooth")}</span>
              <span className="font-display text-2xl font-extrabold text-[#1D304D]">{boothHistory.length}</span>
            </div>
            <div className="p-3.5 rounded-xl bg-[#FAF4E6] border border-[#1D304D]/10 col-span-2 sm:col-span-1">
              <span className="text-[#52647D] font-mono uppercase tracking-wider block text-[10px]">{t("Total Cetak")}</span>
              <span className="font-display text-2xl font-extrabold text-[#1D304D]">
                {boothHistory.reduce((acc, s) => acc + (s.printCount || 0), 0)}
              </span>
            </div>
          </div>
          </div>
        </div>
      </section>

      {/* Main Container */}
      <div className="max-w-7xl mx-auto px-4 sm:px-6 mt-6">
        {/* Navigation Tabs */}
        <div className="flex items-center gap-2 border-b border-[#1D304D]/12 pb-4 mb-6 overflow-x-auto scrollbar-none">
          <button
            type="button"
            onClick={() => setActiveTab('events')}
            className={`px-4 py-2.5 rounded-xl border text-xs font-semibold transition-all flex items-center gap-2 shrink-0 cursor-pointer ${
              activeTab === 'events'
                ? 'bg-[#1D304D] text-[#FFFDF8] border-[#1D304D]'
                : 'bg-[#FFFDF8] text-[#1D304D] border-[#1D304D]/14 hover:border-[#1D304D]/35'
            }`}
          >
            <Camera size={15} />
            <span>{t("Events (")}{events.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('history')}
            className={`px-4 py-2.5 rounded-xl border text-xs font-semibold transition-all flex items-center gap-2 shrink-0 cursor-pointer ${
              activeTab === 'history'
                ? 'bg-[#1D304D] text-[#FFFDF8] border-[#1D304D]'
                : 'bg-[#FFFDF8] text-[#1D304D] border-[#1D304D]/14 hover:border-[#1D304D]/35'
            }`}
          >
            <History size={15} />
            <span>{t("Riwayat Photobooth (")}{boothHistory.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('collections')}
            className={`px-4 py-2.5 rounded-xl border text-xs font-semibold transition-all flex items-center gap-2 shrink-0 cursor-pointer ${
              activeTab === 'collections'
                ? 'bg-[#1D304D] text-[#FFFDF8] border-[#1D304D]'
                : 'bg-[#FFFDF8] text-[#1D304D] border-[#1D304D]/14 hover:border-[#1D304D]/35'
            }`}
          >
            <Layers size={15} />
            <span>{t("Collections (")}{collections.length})</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('upload')}
            className={`px-4 py-2.5 rounded-xl border text-xs font-semibold transition-all flex items-center gap-2 shrink-0 cursor-pointer ${
              activeTab === 'upload'
                ? 'bg-[#1D304D] text-[#FFFDF8] border-[#1D304D]'
                : 'bg-white text-[#1E2D4D] hover:bg-white'
            }`}
          >
            <UploadCloud size={15} />
            <span>{t("Upload event photos")}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('queue')}
            className={`px-4 py-2.5 rounded-xl border border-[#2B2B2B]/12 text-xs font-black tracking-wide transition-all flex items-center gap-2 shrink-0 ${
              activeTab === 'queue'
                ? 'bg-[#425D9A] text-white shadow-2xs'
                : 'bg-white text-[#1E2D4D] hover:bg-white'
            }`}
          >
            <Clock size={15} />
            <span>{t("Processing queue")}</span>
          </button>

          <button
            type="button"
            onClick={() => setActiveTab('leads')}
            className={`px-4 py-2.5 rounded-xl border border-[#2B2B2B]/12 text-xs font-black tracking-wide transition-all flex items-center gap-2 shrink-0 ${
              activeTab === 'leads'
                ? 'bg-[#425D9A] text-white shadow-2xs'
                : 'bg-white text-[#1E2D4D] hover:bg-white'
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

                      <div className="flex items-center gap-1.5 flex-wrap justify-end">
                        <button
                          onClick={() => openEditEventModal(ev)}
                          className="px-2.5 py-1.5 border border-[#223751]/20 bg-white hover:bg-gray-100 rounded flex items-center gap-1 transition-colors text-gray-700"
                          title={t("Edit detail & cover acara")}
                        >
                          <Edit3 size={13} />
                          <span className="hidden sm:inline">{t("Edit")}</span>
                        </button>

                        <button
                          onClick={() => openManageMediaModal(ev)}
                          className="px-2.5 py-1.5 border border-[#223751]/20 bg-white hover:bg-gray-100 rounded flex items-center gap-1 transition-colors text-gray-700"
                          title={t("Kelola foto & cover acara")}
                        >
                          <ImageIcon size={13} />
                          <span className="hidden sm:inline">{t("Foto")}</span>
                        </button>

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

                        <button type="button" aria-label={t("Copy event link")}
                          onClick={() => copyShareLink(ev.slug, false, ev.accessKey)}
                          className="cam-icon-button px-2.5 py-1.5 border border-[#223751]/20 bg-white hover:bg-gray-100 rounded transition-colors"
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

        {/* TAB: PHOTOBOOTH HISTORY */}
        {activeTab === 'history' && (
          <div className="space-y-6">
            {/* Top Toolbar & Summary */}
            <div className="bg-white rounded-xl border border-[#223751]/10 p-6 shadow-sm">
              <div className="flex flex-col md:flex-row md:items-center justify-between gap-4 pb-6 border-b border-gray-100">
                <div>
                  <div className="flex items-center gap-2 mb-1">
                    <span className="px-2 py-0.5 bg-[#FFD100] text-[#223751] font-bold text-[10px] font-mono uppercase tracking-wider rounded">
                      POWERPLAY 3.0 MONITOR
                    </span>
                    <h2 className="text-lg font-serif font-semibold text-[#223751]">
                      {t("Riwayat Sesi Photobooth")}
                    </h2>
                  </div>
                  <p className="text-xs text-gray-500 font-sans">
                    {t("Pantau hasil foto strip HD, rekaman strip video 30 FPS, data leads peserta, dan kontrol cetak ulang fisik.")}
                  </p>
                </div>

                <div className="flex items-center gap-2 flex-wrap">
                  <Link
                    href="/photobooth"
                    className="px-3.5 py-2 bg-[#223751] hover:bg-[#304b70] text-white rounded text-xs font-mono flex items-center gap-1.5 shadow-sm transition-all"
                  >
                    <Camera size={14} />
                    <span>{t("Buka Stand Booth")}</span>
                    <ArrowUpRight size={13} />
                  </Link>

                  <button
                    onClick={exportHistoryCSV}
                    disabled={filteredHistory.length === 0}
                    className="px-3.5 py-2 border border-[#223751]/20 bg-white hover:bg-gray-50 text-gray-700 rounded text-xs font-mono flex items-center gap-1.5 transition-colors disabled:opacity-50"
                  >
                    <FileSpreadsheet size={14} />
                    <span>{t("Export CSV")}</span>
                  </button>

                  <button type="button" aria-label={t("Muat ulang riwayat")}
                    onClick={loadHistoryData}
                    disabled={loadingHistory}
                    className="cam-icon-button p-2 border border-[#223751]/20 bg-white hover:bg-gray-50 text-gray-700 rounded transition-colors"
                    title={t("Muat ulang riwayat")}
                  >
                    <RefreshCw size={14} className={loadingHistory ? 'animate-spin' : ''} />
                  </button>
                </div>
              </div>

              {/* Mini Stats Bar */}
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-4 pt-6">
                <div className="p-3.5 bg-gray-50 rounded-lg border border-gray-100">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-gray-500 block">Total Sesi</span>
                  <span className="text-xl font-bold font-mono text-[#223751]">{boothHistory.length}</span>
                </div>
                <div className="p-3.5 bg-emerald-50 rounded-lg border border-emerald-100">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-emerald-700 block">Terklaim (Data Terisi)</span>
                  <span className="text-xl font-bold font-mono text-emerald-800">
                    {boothHistory.filter(s => s.isUnlocked).length}
                  </span>
                </div>
                <div className="p-3.5 bg-amber-50 rounded-lg border border-amber-100">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-amber-700 block">Total Cetak Fisik</span>
                  <span className="text-xl font-bold font-mono text-amber-900">
                    {boothHistory.reduce((acc, s) => acc + (s.printCount || 0), 0)}x
                  </span>
                </div>
                <div className="p-3.5 bg-blue-50 rounded-lg border border-blue-100">
                  <span className="text-[10px] font-mono uppercase tracking-wider text-blue-700 block">Hasil Sesuai Filter</span>
                  <span className="text-xl font-bold font-mono text-blue-900">{filteredHistory.length}</span>
                </div>
              </div>

              {/* Filters & Search Toolbar */}
              <div className="mt-6 pt-6 border-t border-gray-100 flex flex-col md:flex-row items-center justify-between gap-4">
                <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
                  {/* Event Filter */}
                  <div className="flex items-center gap-1.5 bg-gray-50 px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-mono">
                    <Filter size={13} className="text-gray-400" />
                    <select
                      value={historyFilterEvent}
                      onChange={(e) => setHistoryFilterEvent(e.target.value)}
                      className="bg-transparent border-none outline-hidden text-[#223751] cursor-pointer"
                    >
                      <option value="all">{t("Semua Acara")}</option>
                      {events.map((ev) => (
                        <option key={ev.id} value={ev.id}>{ev.title}</option>
                      ))}
                    </select>
                  </div>

                  {/* Status Filter */}
                  <div className="flex items-center gap-1.5 bg-gray-50 px-3 py-1.5 rounded-lg border border-gray-200 text-xs font-mono">
                    <select
                      value={historyFilterStatus}
                      onChange={(e) => setHistoryFilterStatus(e.target.value as any)}
                      className="bg-transparent border-none outline-hidden text-[#223751] cursor-pointer"
                    >
                      <option value="all">{t("Semua Status")}</option>
                      <option value="unlocked">{t("Terklaim / Unlocked")}</option>
                      <option value="locked">{t("Belum Diklaim / Locked")}</option>
                    </select>
                  </div>

                  {/* Search input */}
                  <div className="relative flex-1 min-w-[200px]">
                    <Search size={14} className="absolute left-3 top-1/2 -translate-y-1/2 text-gray-400" />
                    <input
                      type="text"
                      placeholder={t("Cari Session ID / Peserta...")}
                      value={historySearch}
                      onChange={(e) => setHistorySearch(e.target.value)}
                      className="w-full pl-9 pr-3 py-1.5 bg-gray-50 border border-gray-200 rounded-lg text-xs font-mono outline-hidden focus:border-[#5076AE] focus:bg-white transition-all"
                    />
                  </div>
                </div>

                {/* View Mode Toggle */}
                <div className="flex items-center gap-1 border border-gray-200 p-1 rounded-lg bg-gray-50 self-end md:self-auto shrink-0">
                  <button
                    onClick={() => setHistoryViewMode('grid')}
                    className={`px-2.5 py-1 rounded text-xs font-mono flex items-center gap-1 transition-all ${
                      historyViewMode === 'grid' ? 'bg-white shadow-xs text-[#223751] font-semibold' : 'text-gray-500 hover:text-gray-900'
                    }`}
                  >
                    <Layers size={13} />
                    <span>Grid</span>
                  </button>
                  <button
                    onClick={() => setHistoryViewMode('table')}
                    className={`px-2.5 py-1 rounded text-xs font-mono flex items-center gap-1 transition-all ${
                      historyViewMode === 'table' ? 'bg-white shadow-xs text-[#223751] font-semibold' : 'text-gray-500 hover:text-gray-900'
                    }`}
                  >
                    <BarChart3 size={13} />
                    <span>Tabel</span>
                  </button>
                </div>
              </div>
            </div>

            {/* Reprint Notification Banner */}
            {reprintMessage && (
              <div
                className={`p-4 rounded-xl border flex items-center justify-between gap-3 text-xs font-mono ${
                  reprintMessage.error ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
              >
                <span>{reprintMessage.text}</span>
                <button type="button" aria-label={t('Close')} onClick={() => setReprintMessage(null)} className="cam-icon-button text-gray-400 hover:text-gray-600">
                  <X size={14} />
                </button>
              </div>
            )}

            {/* Content: Loading / Empty / Data */}
            {loadingHistory ? (
              <div className="text-center py-20 bg-white rounded-xl border border-[#223751]/10">
                <div className="w-10 h-10 border-4 border-[#5076AE] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                <p className="text-xs font-mono uppercase tracking-wider text-gray-500">{t("Memuat riwayat photobooth…")}</p>
              </div>
            ) : filteredHistory.length === 0 ? (
              <div className="bg-white rounded-xl border border-[#223751]/10 p-12 text-center max-w-xl mx-auto shadow-sm">
                <Camera size={36} className="text-gray-400 mx-auto mb-3" />
                <h3 className="text-lg font-serif font-light mb-2">{t("Belum Ada Sesi Ditemukan")}</h3>
                <p className="text-xs text-gray-500 font-sans mb-6">
                  {historySearch || historyFilterEvent !== 'all' || historyFilterStatus !== 'all'
                    ? t("Tidak ada sesi yang sesuai dengan kriteria filter pencarian Anda.")
                    : t("Mulai sesi foto pertama pada photobooth stand untuk merekam kenangan.")}
                </p>
                <Link
                  href="/photobooth"
                  className="px-5 py-2.5 bg-[#5076AE] text-white rounded text-xs font-mono uppercase tracking-wider hover:bg-[#3d5e8f] inline-flex items-center gap-1.5"
                >
                  <Camera size={14} />
                  <span>{t("Buka Stand Photobooth")}</span>
                </Link>
              </div>
            ) : historyViewMode === 'grid' ? (
              /* GRID VIEW */
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {filteredHistory.map((session) => (
                  <div
                    key={session.id}
                    className="bg-white rounded-xl overflow-hidden border border-[#223751]/10 shadow-sm hover:shadow-md transition-all flex flex-col justify-between"
                  >
                    {/* Top Thumbnail Preview */}
                    <div
                      onClick={() => {
                        setSelectedSessionPreview(session);
                        setPreviewActiveTab('strip');
                      }}
                      className="relative bg-[#1A2634] aspect-[4/3] flex items-center justify-center p-3 cursor-pointer group overflow-hidden"
                    >
                      {session.thumbnailUrl ? (
                        <img
                          src={getAuthedMediaUrl(session.thumbnailUrl)}
                          alt={`Strip ${session.sessionId}`}
                          className="h-full object-contain group-hover:scale-105 transition-transform duration-300 drop-shadow-md"
                          onError={(e: any) => { e.currentTarget.style.display = 'none'; }}
                        />
                      ) : (
                        <Camera size={32} className="text-gray-500" />
                      )}

                      {/* Video Available Badge */}
                      {session.videoUrl && (
                        <div className="absolute top-2 left-2 px-2 py-1 bg-black/75 backdrop-blur-sm rounded text-[10px] font-mono text-white flex items-center gap-1">
                          <Play size={10} className="text-[#FFD100] fill-[#FFCF36]" />
                          <span>30 FPS Video</span>
                        </div>
                      )}

                      {/* Layout & Filter Tag */}
                      <div className="absolute bottom-2 left-2 px-2 py-0.5 bg-black/75 backdrop-blur-sm rounded text-[10px] font-mono text-gray-200">
                        {session.layout} · {session.filterType || 'normal'}
                      </div>

                      {/* Click overlay hint */}
                      <div className="absolute inset-0 bg-[#223751]/40 opacity-0 group-hover:opacity-100 transition-opacity flex items-center justify-center text-white text-xs font-mono gap-1">
                        <Eye size={16} />
                        <span>Pratinjau Hasil</span>
                      </div>
                    </div>

                    {/* Card Body */}
                    <div className="p-5 flex-1 flex flex-col justify-between">
                      <div>
                        {/* Session ID & Event */}
                        <div className="flex items-center justify-between gap-2 mb-2">
                          <button
                            onClick={() => {
                              navigator.clipboard.writeText(session.sessionId);
                              setCopiedTokenSessionId(session.sessionId);
                              setTimeout(() => setCopiedTokenSessionId(null), 2000);
                            }}
                            className="font-mono text-xs font-bold text-[#223751] hover:text-[#5076AE] flex items-center gap-1 truncate"
                            title="Salin ID Sesi"
                          >
                            <span>{session.sessionId}</span>
                            {copiedTokenSessionId === session.sessionId ? (
                              <Check size={12} className="text-emerald-600 shrink-0" />
                            ) : (
                              <Copy size={12} className="text-gray-400 shrink-0" />
                            )}
                          </button>

                          <span className="px-2 py-0.5 bg-gray-100 text-gray-600 rounded text-[10px] font-mono truncate max-w-[140px]">
                            {session.event?.title || 'Acara'}
                          </span>
                        </div>

                        {/* Lead / Participant Info */}
                        <div className="my-3 p-3 bg-gray-50 rounded-lg border border-gray-100 text-xs font-mono space-y-1">
                          {session.isUnlocked && session.lead ? (
                            <>
                              <div className="flex items-center gap-1.5 text-emerald-800 font-semibold text-[11px] mb-1">
                                <CheckCircle size={12} className="text-emerald-600" />
                                <span>Terklaim ({session.lead.name})</span>
                              </div>
                              <div className="text-gray-600 truncate">
                                💬{' '}
                                <a
                                  href={`https://wa.me/${session.lead.phone.replace(/[^0-9]/g, '')}`}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="text-[#5076AE] hover:underline"
                                >
                                  {session.lead.phone}
                                </a>
                              </div>
                              {session.lead.email && (
                                <div className="text-gray-500 truncate text-[10px]">
                                  ✉️ {session.lead.email}
                                </div>
                              )}
                            </>
                          ) : (
                            <div className="flex items-center gap-1.5 text-gray-500 py-1">
                              <Clock size={12} className="text-amber-500" />
                              <span>Belum dibuka / Belum diisi peserta</span>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Print Tracker & Fast Action */}
                      <div className="pt-3 border-t border-gray-100 flex items-center justify-between gap-2 text-xs font-mono">
                        <span className="px-2 py-1 bg-amber-50 border border-amber-200 text-amber-800 rounded text-[11px] font-semibold flex items-center gap-1">
                          <Printer size={12} />
                          <span>{session.printCount || 0}x Cetak</span>
                        </span>

                        <button
                          onClick={() => handleRecordReprint(session.sessionId)}
                          disabled={reprintingSessionId === session.sessionId}
                          className="px-2.5 py-1 bg-white border border-[#223751]/20 hover:bg-gray-100 rounded text-[11px] font-mono text-gray-700 flex items-center gap-1 transition-colors disabled:opacity-50"
                          title="Tambah catatan cetak ulang fisik untuk sesi ini"
                        >
                          <Plus size={11} />
                          <span>Cetak Ulang (+1)</span>
                        </button>
                      </div>
                    </div>

                    {/* Card Footer Actions */}
                    <div className="p-3 bg-gray-50/70 border-t border-[#223751]/10 flex items-center justify-between gap-2 text-xs font-mono">
                      <button
                        onClick={() => {
                          setSelectedSessionPreview(session);
                          setPreviewActiveTab('strip');
                        }}
                        className="px-2.5 py-1.5 bg-[#223751] hover:bg-[#5076AE] text-white rounded flex items-center gap-1 transition-colors"
                      >
                        <Eye size={12} />
                        <span>Detail & Video</span>
                      </button>

                      <a
                        href={session.claimUrl || `/c/${session.sessionId}`}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="px-2.5 py-1.5 border border-[#223751]/20 bg-white hover:bg-gray-100 rounded flex items-center gap-1 transition-colors text-gray-700"
                        title="Buka Halaman Vault QR Peserta"
                      >
                        <QrCode size={12} />
                        <span>Buka QR</span>
                        <ExternalLink size={10} />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              /* TABLE VIEW */
              <div className="bg-white rounded-xl border border-[#223751]/10 overflow-hidden shadow-sm">
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs font-mono">
                    <thead className="bg-[#223751] text-white uppercase text-[10px] tracking-wider">
                      <tr>
                        <th className="py-3 px-4">Strip</th>
                        <th className="py-3 px-4">Session ID / Acara</th>
                        <th className="py-3 px-4">Waktu</th>
                        <th className="py-3 px-4">Layout & Filter</th>
                        <th className="py-3 px-4">Status & Peserta</th>
                        <th className="py-3 px-4">Cetak</th>
                        <th className="py-3 px-4 text-right">Aksi</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-gray-100">
                      {filteredHistory.map((session) => (
                        <tr key={session.id} className="hover:bg-gray-50/80 transition-colors">
                          <td className="py-3 px-4">
                            <div
                              onClick={() => {
                                setSelectedSessionPreview(session);
                                setPreviewActiveTab('strip');
                              }}
                              className="w-10 h-16 bg-gray-900 rounded overflow-hidden cursor-pointer shrink-0 border border-gray-200"
                            >
                              {session.thumbnailUrl ? (
                                <img
                                  src={getAuthedMediaUrl(session.thumbnailUrl)}
                                  alt="thumbnail"
                                  className="w-full h-full object-cover object-top"
                                  onError={(e: any) => { e.currentTarget.style.display = 'none'; }}
                                />
                              ) : (
                                <div className="w-full h-full flex items-center justify-center text-gray-500">
                                  <Camera size={14} />
                                </div>
                              )}
                            </div>
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-bold text-[#223751] block">{session.sessionId}</span>
                            <span className="text-gray-500 text-[10px]">{session.event?.title || 'Acara'}</span>
                          </td>
                          <td className="py-3 px-4 text-gray-500 text-[11px]">
                            {new Date(session.createdAt).toLocaleString('id-ID', {
                              dateStyle: 'short',
                              timeStyle: 'short',
                            })}
                          </td>
                          <td className="py-3 px-4">
                            <span className="font-semibold block">{session.layout}</span>
                            <span className="text-gray-500 text-[10px]">{session.filterType || 'normal'}</span>
                          </td>
                          <td className="py-3 px-4">
                            {session.isUnlocked && session.lead ? (
                              <div>
                                <span className="font-semibold text-emerald-800 block">{session.lead.name}</span>
                                <span className="text-gray-500 text-[10px]">{session.lead.phone}</span>
                              </div>
                            ) : (
                              <span className="px-2 py-0.5 bg-gray-100 text-gray-500 rounded text-[10px]">
                                Belum Terklaim
                              </span>
                            )}
                          </td>
                          <td className="py-3 px-4">
                            <span className="px-2 py-0.5 bg-amber-50 text-amber-800 border border-amber-200 rounded font-bold">
                              {session.printCount || 0}x
                            </span>
                          </td>
                          <td className="py-3 px-4 text-right">
                            <div className="flex items-center justify-end gap-1.5">
                              <button
                                onClick={() => handleRecordReprint(session.sessionId)}
                                disabled={reprintingSessionId === session.sessionId}
                                className="px-2 py-1 bg-white border border-[#223751]/20 hover:bg-gray-100 rounded text-[10px] text-gray-700"
                                title="Cetak Ulang (+1)"
                              >
                                +1 Cetak
                              </button>
                              <button
                                onClick={() => {
                                  setSelectedSessionPreview(session);
                                  setPreviewActiveTab('strip');
                                }}
                                className="px-2 py-1 bg-[#223751] text-white hover:bg-[#5076AE] rounded text-[10px]"
                              >
                                Detail
                              </button>
                              <a
                                href={session.claimUrl || `/c/${session.sessionId}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="p-1 border border-gray-200 rounded text-gray-500 hover:text-gray-700"
                                title="Buka QR"
                              >
                                <ExternalLink size={12} />
                              </a>
                            </div>
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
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
          <div className="max-w-3xl mx-auto space-y-6">
            {/* Google Drive Recursive Folder Scanner (Photo-First + Guarded Video AI) */}
            <DriveFolderImportCard
              eventSlug={selectedUploadEventSlug}
              events={events}
              isId={language === 'id'}
              onJumpToQueue={() => {
                if (selectedUploadEventSlug) setQueueEventSlug(selectedUploadEventSlug);
                setActiveTab('queue');
              }}
            />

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
                className={`border-2 border-dashed border-[#174C48]/35 hover:border-[#84254F] bg-[#FAF6EB] rounded-xl text-center cursor-pointer transition-colors mb-4 ${uploadFiles.length > 0 ? 'p-5' : 'p-7'}`}
              >
                <input
                  type="file"
                  multiple
                  ref={fileInputRef}
                  onChange={handleFileSelection}
                  accept="image/jpeg,image/png,image/webp,video/mp4,video/quicktime"
                  className="hidden"
                />
                <Camera size={uploadFiles.length > 0 ? 28 : 34} className="text-[#84254F] mx-auto mb-2" />
                <h4 className="text-sm font-bold text-[#17352F] mb-1">
                  {t("Choose files or drag them here")}</h4>
                <p className="text-xs text-[#48625A] font-sans">
                  {t("JPG, PNG, WebP, MP4, MOV · photos up to 15 MB, videos up to 3 GB")}</p>
              </div>

              {/* Primary Upload CTA & Progress — always visible right above file list */}
              {uploading ? (
                <div className="mb-5 p-4 rounded-xl bg-[#FAF6EB] border border-[#174C48]/20 space-y-2.5">
                  <div className="flex items-center justify-between text-xs font-mono font-semibold text-[#17352F]">
                    <span>{t("Uploading file")}{" "}{uploadProgress.current} {" "}{t("of")}{" "}{uploadProgress.total}...</span>
                    <span>{Math.round((uploadProgress.current / Math.max(1, uploadProgress.total)) * 100)}%</span>
                  </div>
                  <div className="w-full bg-[#E5D7B8] h-2.5 rounded-full overflow-hidden">
                    <div
                      className="bg-[#84254F] h-full transition-all duration-300"
                      style={{ width: `${(uploadProgress.current / Math.max(1, uploadProgress.total)) * 100}%` }}
                    />
                  </div>
                </div>
              ) : (
                <div className="mb-5">
                  <button
                    type="button"
                    disabled={uploadFiles.length === 0 || !selectedUploadEventSlug}
                    onClick={handleStartUpload}
                    className="w-full py-3.5 px-5 bg-[#84254F] hover:bg-[#9B305C] disabled:bg-[#E7DCC5] disabled:text-[#7A6D5A] text-white font-bold text-sm rounded-xl transition-all shadow-[3px_4px_0_#5B1C39] disabled:shadow-none flex items-center justify-center gap-2.5 cursor-pointer disabled:cursor-not-allowed"
                  >
                    <UploadCloud size={18} />
                    <span>
                      {uploadFiles.length > 0
                        ? (language === 'id'
                            ? `Unggah ${uploadFiles.length} File ke Acara Sekarang`
                            : `Upload ${uploadFiles.length} Files Now`)
                        : (language === 'id'
                            ? 'Pilih File Terlebih Dahulu untuk Mengunggah'
                            : 'Select Files First to Upload')}
                    </span>
                  </button>
                </div>
              )}

              {uploadSuccessMsg && (
                <div className="mb-5 p-4 bg-emerald-50 border border-emerald-200 rounded-xl text-xs font-sans text-emerald-800 flex items-start gap-2">
                  <CheckCircle2 size={16} className="text-emerald-600 shrink-0 mt-0.5" />
                  <span>{uploadSuccessMsg}</span>
                </div>
              )}

              {/* Staged files list */}
              {uploadFiles.length > 0 && (
                <div>
                  <div className="flex items-center justify-between text-xs font-mono text-[#48625A] mb-2">
                    <span>
                      {uploadFiles.length} {t("files selected:")}{" "}
                      <strong className="text-[#17352F]">
                        ({(uploadFiles.reduce((acc, f) => acc + f.size, 0) / (1024 * 1024)).toFixed(1)} MB)
                      </strong>
                    </span>
                    <button
                      type="button"
                      disabled={uploading}
                      onClick={() => setUploadFiles([])}
                      className="text-red-600 hover:underline font-semibold cursor-pointer disabled:opacity-50"
                    >
                      {t("Clear selection")}</button>
                  </div>
                  <div className="max-h-52 overflow-y-auto space-y-1.5 border border-[#17352F]/12 rounded-xl p-2 bg-[#FAF6EB]/65">
                    {uploadFiles.map((f, i) => (
                      <div
                        key={`${f.name}-${f.size}-${i}`}
                        className="flex items-center justify-between gap-2 text-xs font-mono text-[#17352F] bg-white px-2.5 py-2 rounded-lg border border-[#17352F]/8"
                      >
                        <span className="truncate flex-1">{f.name}</span>
                        <span className="text-[#6B7E76] shrink-0">{(f.size / (1024 * 1024)).toFixed(1)} MB</span>
                        {!uploading && (
                          <button
                            type="button"
                            aria-label={`Hapus ${f.name}`}
                            onClick={() => setUploadFiles((prev) => prev.filter((_, idx) => idx !== i))}
                            className="p-0.5 text-[#6B7E76] hover:text-red-600 transition-colors cursor-pointer"
                          >
                            <X size={14} />
                          </button>
                        )}
                      </div>
                    ))}
                  </div>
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
                  <button type="button" aria-label={t("Refresh queue")}
                    onClick={() => loadQueueData(queueEventSlug)}
                    disabled={loadingQueue}
                    className="cam-icon-button p-1.5 border border-[#223751]/20 rounded hover:bg-gray-100 transition-colors"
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

              {/* Google Drive Auto-Sync Status Card */}
              {eventQueue?.drive && (
                <div className="mb-6 p-4 rounded-xl border border-[#223751]/15 bg-[#FAF7F0] space-y-3">
                  <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                    <div className="flex items-start gap-2.5">
                      <div
                        className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${
                          eventQueue.drive.configured
                            ? 'bg-emerald-700 text-white'
                            : 'bg-amber-600 text-white'
                        }`}
                      >
                        <HardDrive size={17} />
                      </div>
                      <div>
                        <div className="flex items-center gap-2 flex-wrap">
                          <span className="text-xs font-bold text-[#223751]">
                            Google Drive Full-Size Sync
                          </span>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[10px] font-bold uppercase ${
                              eventQueue.drive.configured
                                ? 'bg-emerald-100 text-emerald-800 border border-emerald-300'
                                : 'bg-amber-100 text-amber-800 border border-amber-300'
                            }`}
                          >
                            {eventQueue.drive.configured
                              ? eventQueue.drive.authMode === 'oauth2'
                                ? 'Terhubung · OAuth2'
                                : 'Terhubung · Service Account'
                              : 'Belum Terhubung'}
                          </span>
                        </div>
                        <p className="text-[11px] text-gray-600 mt-0.5">
                          {eventQueue.drive.configured ? (
                            <>
                              {eventQueue.drive.connectedEmail ? `Akun: ${eventQueue.drive.connectedEmail} · ` : ''}
                              <strong>{eventQueue.drive.uploaded}</strong> / {eventQueue.queue.uploaded} di Google Drive
                              {eventQueue.drive.pending + eventQueue.drive.uploading > 0 &&
                                ` · ${eventQueue.drive.pending + eventQueue.drive.uploading} antre`}
                              {eventQueue.drive.failed > 0 && ` · ${eventQueue.drive.failed} gagal`}
                              {eventQueue.drive.bytesFreed > 0 &&
                                ` · Hemat ${(eventQueue.drive.bytesFreed / (1024 * 1024)).toFixed(1)} MB disk`}
                            </>
                          ) : (
                            'Foto asli resolusi penuh saat ini tersimpan di disk lokal server. Hubungkan Google Drive untuk auto-upload & hemat storage VPS.'
                          )}
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-2 flex-wrap shrink-0">
                      {eventQueue.drive.eventDriveFolderUrl && (
                        <a
                          href={eventQueue.drive.eventDriveFolderUrl}
                          target="_blank"
                          rel="noreferrer"
                          className="px-3 py-1.5 rounded-lg bg-white hover:bg-gray-50 border border-[#223751]/20 text-[11px] font-semibold text-[#223751] inline-flex items-center gap-1"
                        >
                          <ExternalLink size={12} />
                          <span>Folder Drive</span>
                        </a>
                      )}
                      {eventQueue.drive.configured && (
                        <button
                          type="button"
                          onClick={() => void handleSyncQueueDrive()}
                          disabled={syncingQueueDrive}
                          className="px-3 py-1.5 rounded-lg bg-emerald-700 hover:bg-emerald-800 text-white text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                        >
                          <RefreshCw size={12} className={syncingQueueDrive ? 'animate-spin' : ''} />
                          <span>{syncingQueueDrive ? 'Menyinkronkan…' : 'Sync Drive Sekarang'}</span>
                        </button>
                      )}
                      <Link
                        href="/portal/settings#gdrive"
                        className="px-3 py-1.5 rounded-lg bg-[#84254F] hover:bg-[#6E1D41] text-white text-[11px] font-semibold inline-flex items-center gap-1"
                      >
                        <span>Pengaturan Drive</span>
                        <ArrowUpRight size={12} />
                      </Link>
                    </div>
                  </div>

                  {queueDriveMsg && (
                    <div
                      className={`p-2.5 rounded-lg text-[11px] font-semibold border ${
                        queueDriveMsg.ok
                          ? 'bg-emerald-50 border-emerald-200 text-emerald-900'
                          : 'bg-rose-50 border-rose-200 text-rose-900'
                      }`}
                    >
                      {queueDriveMsg.text}
                    </div>
                  )}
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
                          <th className="py-2.5 px-4">Google Drive</th>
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
                            <td className="py-2 px-4 text-[11px] font-sans">
                              {item.driveSyncStatus === 'UPLOADED' && item.driveUrl ? (
                                <a
                                  href={item.driveUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 font-semibold hover:bg-emerald-100"
                                >
                                  <HardDrive size={11} />
                                  <span>Drive HD</span>
                                  <ExternalLink size={10} />
                                </a>
                              ) : item.driveSyncStatus === 'UPLOADING' ? (
                                <span className="inline-flex items-center gap-1 text-blue-700 font-semibold">
                                  <RefreshCw size={11} className="animate-spin" /> Mengunggah…
                                </span>
                              ) : item.driveSyncStatus === 'PENDING' ? (
                                <span className="inline-flex items-center gap-1 text-amber-700 font-semibold">
                                  <Clock size={11} /> Antre Drive
                                </span>
                              ) : item.driveSyncStatus === 'FAILED' ? (
                                <span
                                  className="inline-flex items-center gap-1 text-rose-700 font-semibold"
                                  title={item.driveSyncError || 'Upload Drive gagal'}
                                >
                                  <AlertCircle size={11} /> Gagal Drive
                                </span>
                              ) : (
                                <span className="text-gray-500 font-mono text-[10px]">
                                  Lokal{item.originalSize ? ` (${(item.originalSize / (1024 * 1024)).toFixed(1)} MB)` : ''}
                                </span>
                              )}
                            </td>
                            <td className="py-2 px-4 font-mono text-gray-600">
                              {item.aiRetries > 0 ? `${item.aiRetries}x` : '—'}
                            </td>
                            <td className="py-2 px-4 text-xs font-mono text-gray-500 max-w-xs truncate" title={item.driveSyncError || item.aiError || ''}>
                              {item.aiError ? (
                                <span className="text-rose-600 font-sans">{item.aiError}</span>
                              ) : item.driveSyncError ? (
                                <span className="text-rose-600 font-sans">Drive: {item.driveSyncError}</span>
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
                      className="px-4 py-2 bg-[#223751] hover:bg-[#16223C] text-white rounded text-xs font-mono uppercase tracking-wider flex items-center gap-2 transition-colors shadow-2xs"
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
                          <th className="py-2.5 px-4">{t("Persetujuan")}</th>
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
                            <td className="py-3 px-4 font-mono text-[10px] text-emerald-700 font-semibold">
                              v{lead.consentVersion || '2026.1'}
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
            <button type="button" aria-label={t('Close')}
              onClick={() => setShowNewEventModal(false)}
              className="cam-icon-button absolute top-4 right-4 text-gray-400 hover:text-gray-600"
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
            <button type="button" aria-label={t('Close')}
              onClick={() => setShowNewCollectionModal(false)}
              className="cam-icon-button absolute top-4 right-4 text-gray-400 hover:text-gray-600"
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
            <button type="button" aria-label={t('Close')}
              onClick={() => {
                setInvitingEvent(null);
                setCreatedInviteLink(null);
              }}
              className="cam-icon-button absolute top-4 right-4 text-gray-400 hover:text-gray-600"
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
                          <button aria-label={t("Remove member")}
                            type="button"
                            onClick={() => handleRemoveMember(mem.user.id)}
                            className="cam-icon-button p-1 text-gray-400 hover:text-rose-600 transition-colors"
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
                className="cam-icon-button p-1.5 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100 transition-colors"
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
                      <option value="a5-collage">A5 Poster Collage (5 Foto · Printer Biasa)</option>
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
                className="cam-icon-button p-1.5 text-gray-400 hover:text-gray-700 rounded-lg hover:bg-gray-100 transition-colors"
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
                <button type="button" aria-label={t('Close')}
                  onClick={() => setAnalyticsEvent(null)}
                  className="cam-icon-button p-1 hover:bg-gray-100 rounded-lg text-gray-400 hover:text-gray-600 transition-colors"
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

      {/* EDIT EVENT MODAL */}
      {editingEvent && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-xl border border-[#223751]/15 max-w-lg w-full p-6 shadow-2xl relative my-8">
            <button type="button" aria-label={t('Close')}
              onClick={() => setEditingEvent(null)}
              className="cam-icon-button absolute top-4 right-4 text-gray-400 hover:text-gray-600"
            >
              <X size={20} />
            </button>

            <div className="flex items-center gap-2 mb-4 pb-3 border-b border-gray-100">
              <div className="w-8 h-8 rounded-lg bg-[#5076AE]/10 flex items-center justify-center text-[#5076AE]">
                <Edit3 size={18} />
              </div>
              <div>
                <h3 className="font-semibold text-base text-[#223751]">{t("Edit Detail Acara")}</h3>
                <p className="text-xs text-gray-500 font-mono">/{editingEvent.slug}</p>
              </div>
            </div>

            {editEventError && (
              <div className="p-3 mb-4 bg-rose-50 border border-rose-200 text-rose-800 rounded-lg text-xs font-mono">
                {editEventError}
              </div>
            )}

            <form onSubmit={handleSaveEditEvent} className="space-y-4">
              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-gray-600 mb-1">
                  {t("Nama / Judul Acara")}
                </label>
                <input
                  type="text"
                  required
                  value={editEventForm.title}
                  onChange={(e) => setEditEventForm({ ...editEventForm, title: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-sm focus:border-[#5076AE] outline-hidden font-sans"
                />
              </div>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <div>
                  <label className="block text-xs font-mono uppercase tracking-wider text-gray-600 mb-1">
                    {t("Tanggal Acara")}
                  </label>
                  <input
                    type="date"
                    value={editEventForm.date}
                    onChange={(e) => setEditEventForm({ ...editEventForm, date: e.target.value })}
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-xs font-mono focus:border-[#5076AE] outline-hidden"
                  />
                </div>

                <div>
                  <label className="block text-xs font-mono uppercase tracking-wider text-gray-600 mb-1">
                    {t("Lokasi")}
                  </label>
                  <input
                    type="text"
                    value={editEventForm.location}
                    onChange={(e) => setEditEventForm({ ...editEventForm, location: e.target.value })}
                    placeholder="mis. Grand Ballroom Jakarta"
                    className="w-full px-3 py-2 border border-gray-200 rounded-lg text-xs focus:border-[#5076AE] outline-hidden"
                  />
                </div>
              </div>

              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-gray-600 mb-1">
                  {t("URL Foto Cover")}
                </label>
                <input
                  type="text"
                  value={editEventForm.coverUrl}
                  onChange={(e) => setEditEventForm({ ...editEventForm, coverUrl: e.target.value })}
                  placeholder="https://... atau pilih dari tab 'Foto' acara"
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-xs font-mono focus:border-[#5076AE] outline-hidden"
                />
                <span className="text-[10px] text-gray-400 block mt-1 font-mono">
                  Tip: Anda juga dapat memilih langsung dari foto dokumentasi acara di tombol 'Foto'.
                </span>
              </div>

              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-gray-600 mb-1">
                  {t("Deskripsi Acara")}
                </label>
                <textarea
                  rows={3}
                  value={editEventForm.description}
                  onChange={(e) => setEditEventForm({ ...editEventForm, description: e.target.value })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-xs focus:border-[#5076AE] outline-hidden font-sans"
                />
              </div>

              <div>
                <label className="block text-xs font-mono uppercase tracking-wider text-gray-600 mb-1">
                  {t("Akses Galeri")}
                </label>
                <select
                  value={editEventForm.accessMode}
                  onChange={(e) => setEditEventForm({ ...editEventForm, accessMode: e.target.value as any })}
                  className="w-full px-3 py-2 border border-gray-200 rounded-lg text-xs font-mono focus:border-[#5076AE] outline-hidden cursor-pointer"
                >
                  <option value="PUBLIC">{t("Publik (Bisa diakses siapapun)")}</option>
                  <option value="UNLISTED">{t("Unlisted (Hanya yang memiliki tautan/kunci)")}</option>
                  <option value="INVITED_ONLY">{t("Undangan Saja (Hanya email terdaftar)")}</option>
                </select>
              </div>

              <div className="pt-4 border-t border-gray-100 flex items-center justify-end gap-2">
                <button
                  type="button"
                  onClick={() => setEditingEvent(null)}
                  className="px-4 py-2 border border-gray-200 text-gray-600 hover:bg-gray-50 rounded-lg text-xs font-mono transition-colors"
                >
                  {t("Batal")}
                </button>
                <button
                  type="submit"
                  disabled={savingEditEvent}
                  className="px-5 py-2 bg-[#223751] hover:bg-[#5076AE] text-white rounded-lg text-xs font-mono uppercase tracking-wider flex items-center gap-1.5 transition-colors disabled:opacity-50"
                >
                  {savingEditEvent ? (
                    <>
                      <RefreshCw size={13} className="animate-spin" />
                      <span>{t("Menyimpan…")}</span>
                    </>
                  ) : (
                    <span>{t("Simpan Perubahan")}</span>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* MANAGE EVENT MEDIA MODAL */}
      {managingMediaEvent && (
        <div className="fixed inset-0 z-50 bg-black/60 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-4xl w-full p-6 shadow-2xl relative my-8 max-h-[90vh] flex flex-col text-[#223751]">
            <button type="button" aria-label={t('Close')}
              onClick={() => setManagingMediaEvent(null)}
              className="cam-icon-button absolute top-4 right-4 text-gray-400 hover:text-gray-600"
            >
              <X size={20} />
            </button>

            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 pb-4 border-b border-gray-100">
              <div className="flex items-center gap-2">
                <div className="w-9 h-9 rounded-xl bg-[#FFD100]/20 flex items-center justify-center text-[#223751]">
                  <ImageIcon size={20} />
                </div>
                <div>
                  <h3 className="font-semibold text-base">{t("Kelola Foto & Cover Acara")}</h3>
                  <p className="text-xs text-gray-500 font-mono">{managingMediaEvent.title} (/{managingMediaEvent.slug})</p>
                </div>
              </div>

              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    const slug = managingMediaEvent.slug;
                    setManagingMediaEvent(null);
                    setSelectedUploadEventSlug(slug);
                    setActiveTab('upload');
                  }}
                  className="px-3 py-1.5 bg-[#5076AE] hover:bg-[#3d5e8f] text-white rounded-lg text-xs font-mono flex items-center gap-1.5 transition-colors"
                >
                  <UploadCloud size={14} />
                  <span>{t("Upload Foto Baru")}</span>
                </button>

                <button type="button" aria-label="Muat Ulang"
                  onClick={() => openManageMediaModal(managingMediaEvent)}
                  disabled={loadingEventMedia}
                  className="cam-icon-button p-1.5 border border-gray-200 hover:bg-gray-100 rounded-lg text-gray-600 transition-colors"
                  title="Muat Ulang"
                >
                  <RefreshCw size={14} className={loadingEventMedia ? 'animate-spin' : ''} />
                </button>
              </div>
            </div>

            {eventMediaMessage && (
              <div
                className={`p-3 my-3 rounded-lg border text-xs font-mono flex items-center justify-between ${
                  eventMediaMessage.error ? 'bg-rose-50 border-rose-200 text-rose-800' : 'bg-emerald-50 border-emerald-200 text-emerald-800'
                }`}
              >
                <span>{eventMediaMessage.text}</span>
                <button type="button" aria-label={t('Close')} onClick={() => setEventMediaMessage(null)} className="cam-icon-button text-gray-400 hover:text-gray-600">
                  <X size={12} />
                </button>
              </div>
            )}

            {/* Media Grid / Empty / Loading */}
            <div className="flex-1 overflow-y-auto py-4">
              {loadingEventMedia ? (
                <div className="text-center py-20">
                  <div className="w-10 h-10 border-4 border-[#5076AE] border-t-transparent rounded-full animate-spin mx-auto mb-3" />
                  <p className="text-xs font-mono uppercase tracking-wider text-gray-500">{t("Memuat foto acara…")}</p>
                </div>
              ) : eventMediaList.length === 0 ? (
                <div className="text-center py-16 text-gray-400 text-xs font-mono">
                  <ImageIcon size={32} className="mx-auto mb-2 text-gray-300" />
                  <p>{t("Belum ada foto yang diunggah untuk acara ini.")}</p>
                  <button
                    onClick={() => {
                      const slug = managingMediaEvent.slug;
                      setManagingMediaEvent(null);
                      setSelectedUploadEventSlug(slug);
                      setActiveTab('upload');
                    }}
                    className="mt-3 px-4 py-2 bg-[#5076AE] text-white rounded text-xs uppercase tracking-wider hover:bg-[#3d5e8f]"
                  >
                    {t("Unggah Foto Pertama")}
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                  {eventMediaList.map((media) => {
                    const isCover =
                      managingMediaEvent.coverUrl &&
                      (managingMediaEvent.coverUrl === media.previewUrl ||
                        managingMediaEvent.coverUrl === (media as any).url ||
                        managingMediaEvent.coverUrl.includes(media.previewUrl));

                    return (
                      <div
                        key={media.id}
                        className={`group relative rounded-xl overflow-hidden border transition-all flex flex-col justify-between ${
                          isCover ? 'border-[#FFCF36] ring-2 ring-[#FFCF36]/40 bg-amber-50/20' : 'border-gray-200 bg-gray-50 hover:border-gray-300'
                        }`}
                      >
                        <div className="aspect-square bg-gray-900 relative overflow-hidden">
                          <img
                            src={media.thumbnailUrl?.startsWith('http') ? media.thumbnailUrl : `${API_BASE}${media.thumbnailUrl || media.previewUrl}`}
                            alt="Media item"
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                          />

                          {isCover && (
                            <div className="absolute top-2 left-2 px-2 py-0.5 bg-[#FFD100] text-[#223751] font-bold text-[10px] font-mono rounded shadow-xs flex items-center gap-1">
                              <Sparkles size={11} />
                              <span>COVER</span>
                            </div>
                          )}

                          <div className="absolute bottom-2 right-2 px-1.5 py-0.5 bg-black/70 backdrop-blur-sm text-white rounded text-[9px] font-mono">
                            AI: {media.aiStatus || 'DONE'}
                          </div>
                        </div>

                        {/* Card Controls */}
                        <div className="p-2.5 flex items-center justify-between gap-1 bg-white border-t border-gray-100 text-[11px] font-mono">
                          {!isCover ? (
                            <button
                              onClick={() => handleSetCoverPhoto(media.previewUrl || (media as any).url, media.id)}
                              disabled={settingCoverMediaId === media.id}
                              className="px-2 py-1 bg-gray-100 hover:bg-[#FFD100] hover:text-[#223751] rounded text-[10px] text-gray-700 transition-colors flex-1 text-center truncate"
                              title="Jadikan sebagai cover utama acara ini"
                            >
                              {settingCoverMediaId === media.id ? 'Mengatur…' : 'Set Cover'}
                            </button>
                          ) : (
                            <span className="text-[10px] text-amber-700 font-semibold px-2 py-1 bg-amber-50 rounded flex-1 text-center truncate">
                              Cover Aktif
                            </span>
                          )}

                          <button type="button" aria-label="Hapus foto permanen"
                            onClick={() => handleDeleteMedia(media.id)}
                            disabled={deletingMediaId === media.id}
                            className="cam-icon-button p-1 hover:bg-rose-50 text-gray-400 hover:text-rose-600 rounded transition-colors"
                            title="Hapus foto permanen"
                          >
                            <Trash2 size={13} />
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            <div className="pt-4 border-t border-gray-100 flex items-center justify-between">
              <span className="text-xs text-gray-400 font-mono">
                Total {eventMediaList.length} media tersimpan
              </span>
              <button
                type="button"
                onClick={() => setManagingMediaEvent(null)}
                className="px-4 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg text-xs font-mono text-gray-700"
              >
                {t("Tutup")}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* SESSION PREVIEW & 30 FPS VIDEO MODAL */}
      {selectedSessionPreview && (
        <div className="fixed inset-0 z-50 bg-black/70 backdrop-blur-sm flex items-center justify-center p-4 overflow-y-auto">
          <div className="bg-white rounded-2xl max-w-4xl w-full p-6 shadow-2xl relative my-8 max-h-[92vh] flex flex-col text-[#223751]">
            <button type="button" aria-label={t('Close')}
              onClick={() => setSelectedSessionPreview(null)}
              className="cam-icon-button absolute top-4 right-4 text-gray-400 hover:text-gray-600 z-10"
            >
              <X size={20} />
            </button>

            {/* Modal Header */}
            <div className="flex items-center gap-3 pb-4 border-b border-gray-100">
              <div className="w-9 h-9 rounded-xl bg-[#223751] text-white flex items-center justify-center">
                <Camera size={18} />
              </div>
              <div>
                <div className="flex items-center gap-2">
                  <h3 className="font-semibold text-base font-serif text-[#223751]">
                    Detail Sesi: {selectedSessionPreview.sessionId}
                  </h3>
                  <span className="px-2 py-0.5 bg-gray-100 text-gray-700 rounded text-[10px] font-mono">
                    {selectedSessionPreview.event?.title || 'Photobooth'}
                  </span>
                </div>
                <p className="text-xs text-gray-500 font-mono">
                  {new Date(selectedSessionPreview.createdAt).toLocaleString('id-ID', {
                    dateStyle: 'full',
                    timeStyle: 'medium',
                  })}
                </p>
              </div>
            </div>

            {/* Modal Body */}
            <div className="flex-1 overflow-y-auto py-5 grid grid-cols-1 md:grid-cols-2 gap-6">
              {/* Left Column: Visual Asset Switcher */}
              <div className="flex flex-col space-y-3">
                <div className="flex items-center gap-1.5 border-b border-gray-100 pb-2 text-xs font-mono">
                  <button
                    onClick={() => setPreviewActiveTab('strip')}
                    className={`px-3 py-1.5 rounded transition-all flex items-center gap-1 ${
                      previewActiveTab === 'strip' ? 'bg-[#223751] text-white' : 'text-gray-500 hover:bg-gray-100'
                    }`}
                  >
                    <ImageIcon size={13} />
                    <span>Strip HD</span>
                  </button>

                  {selectedSessionPreview.videoUrl && (
                    <button
                      onClick={() => setPreviewActiveTab('video')}
                      className={`px-3 py-1.5 rounded transition-all flex items-center gap-1 ${
                        previewActiveTab === 'video' ? 'bg-[#223751] text-white' : 'text-gray-500 hover:bg-gray-100'
                      }`}
                    >
                      <Film size={13} />
                      <span>Video 30 FPS</span>
                    </button>
                  )}

                  {selectedSessionPreview.gifUrl && (
                    <button
                      onClick={() => setPreviewActiveTab('gif')}
                      className={`px-3 py-1.5 rounded transition-all flex items-center gap-1 ${
                        previewActiveTab === 'gif' ? 'bg-[#223751] text-white' : 'text-gray-500 hover:bg-gray-100'
                      }`}
                    >
                      <Sparkles size={13} />
                      <span>GIF Loop</span>
                    </button>
                  )}

                  <button
                    onClick={() => setPreviewActiveTab('folder')}
                    className={`px-3 py-1.5 rounded transition-all flex items-center gap-1 ${
                      previewActiveTab === 'folder' ? 'bg-[#223751] text-white font-bold' : 'text-gray-500 hover:bg-gray-100'
                    }`}
                  >
                    <FolderArchive size={13} />
                    <span>Isi Folder Lengkap</span>
                  </button>
                </div>

                <div className="bg-[#101720] rounded-xl p-3 flex items-center justify-center min-h-[380px] max-h-[460px] overflow-hidden">
                  {previewActiveTab === 'strip' && (
                    <img
                      src={getAuthedMediaUrl(selectedSessionPreview.stripUrl || selectedSessionPreview.thumbnailUrl)}
                      alt="Strip Full"
                      className="max-h-[430px] w-auto object-contain drop-shadow-xl"
                    />
                  )}

                  {previewActiveTab === 'video' && selectedSessionPreview.videoUrl && (
                    <video
                      src={getAuthedMediaUrl(selectedSessionPreview.videoUrl)}
                      controls
                      autoPlay
                      loop
                      playsInline
                      className="max-h-[430px] w-auto object-contain rounded drop-shadow-xl"
                    />
                  )}

                  {previewActiveTab === 'gif' && selectedSessionPreview.gifUrl && (
                    <img
                      src={getAuthedMediaUrl(selectedSessionPreview.gifUrl)}
                      alt="GIF Animation"
                      className="max-h-[430px] w-auto object-contain rounded drop-shadow-xl"
                    />
                  )}

                  {previewActiveTab === 'folder' && (
                    <div className="w-full h-full text-xs font-mono text-gray-200 space-y-3.5 overflow-y-auto max-h-[440px] pr-1">
                      {/* ZIP Download Banner */}
                      <div className="p-3 bg-[#1A2634] rounded-lg border border-[#2B3E54] flex items-center justify-between">
                        <div>
                          <span className="font-bold text-white block">Folder Lengkap Sesi</span>
                          <span className="text-[10px] text-gray-400">
                            Semua master strip, video loop, GIF, dan foto/video mentah tiap pose
                          </span>
                        </div>
                        <a
                          href={getAuthedMediaUrl(`/api/booth/session/${selectedSessionPreview.sessionId}/download-all`)}
                          className="px-3 py-1.5 bg-[#FFD100] hover:bg-[#f5c225] text-[#223751] font-bold rounded text-xs flex items-center gap-1.5 transition-colors shrink-0"
                        >
                          <Download size={13} />
                          <span>Unduh ZIP</span>
                        </a>
                      </div>

                      {/* 1. Master Output Files (Framed) */}
                      <div className="space-y-1.5">
                        <span className="text-[10px] font-bold text-[#FFD100] uppercase tracking-wider block">
                          Master Berkas Akhir (Framed)
                        </span>
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                          {/* Strip Filtered */}
                          <div className="p-2 bg-[#141E2A] rounded border border-gray-800 flex items-center justify-between">
                            <div className="min-w-0">
                              <span className="font-bold text-white text-[11px] truncate block">strip.png</span>
                              <span className="text-[9px] text-emerald-400 font-semibold">Hasil Filtered (300 DPI)</span>
                            </div>
                            <a
                              href={getAuthedMediaUrl(`/api/booth/session/${selectedSessionPreview.sessionId}/file/final/strip.png`)}
                              target="_blank"
                              download
                              className="p-1.5 bg-[#223751] hover:bg-[#304b70] text-[#FFD100] rounded"
                              title="Download strip.png"
                            >
                              <Download size={12} />
                            </a>
                          </div>

                          {/* Strip Clean Original */}
                          {selectedSessionPreview.files?.originalStrip && (
                            <div className="p-2 bg-[#141E2A] rounded border border-gray-800 flex items-center justify-between">
                              <div className="min-w-0">
                                <span className="font-bold text-white text-[11px] truncate block">{selectedSessionPreview.files.originalStrip}</span>
                                <span className="text-[9px] text-cyan-400 font-semibold">Strip Asli / Polos</span>
                              </div>
                              <a
                                href={getAuthedMediaUrl(`/api/booth/session/${selectedSessionPreview.sessionId}/file/final/${selectedSessionPreview.files.originalStrip}`)}
                                target="_blank"
                                download
                                className="p-1.5 bg-[#223751] hover:bg-[#304b70] text-cyan-300 rounded"
                                title="Download strip_original.png"
                              >
                                <Download size={12} />
                              </a>
                            </div>
                          )}

                          {/* Video Strip Filtered */}
                          {selectedSessionPreview.files?.finalWebm && (
                            <div className="p-2 bg-[#141E2A] rounded border border-gray-800 flex items-center justify-between">
                              <div className="min-w-0">
                                <span className="font-bold text-white text-[11px] truncate block">{selectedSessionPreview.files.finalWebm}</span>
                                <span className="text-[9px] text-emerald-400 font-semibold">Video 30 FPS Filtered</span>
                              </div>
                              <a
                                href={getAuthedMediaUrl(`/api/booth/session/${selectedSessionPreview.sessionId}/file/final/${selectedSessionPreview.files.finalWebm}`)}
                                target="_blank"
                                download
                                className="p-1.5 bg-[#223751] hover:bg-[#304b70] text-[#FFD100] rounded"
                                title="Download Video Filtered"
                              >
                                <Download size={12} />
                              </a>
                            </div>
                          )}

                          {/* Video Strip Clean */}
                          {selectedSessionPreview.files?.originalWebm && (
                            <div className="p-2 bg-[#141E2A] rounded border border-gray-800 flex items-center justify-between">
                              <div className="min-w-0">
                                <span className="font-bold text-white text-[11px] truncate block">{selectedSessionPreview.files.originalWebm}</span>
                                <span className="text-[9px] text-cyan-400 font-semibold">Video 30 FPS Clean</span>
                              </div>
                              <a
                                href={getAuthedMediaUrl(`/api/booth/session/${selectedSessionPreview.sessionId}/file/final/${selectedSessionPreview.files.originalWebm}`)}
                                target="_blank"
                                download
                                className="p-1.5 bg-[#223751] hover:bg-[#304b70] text-cyan-300 rounded"
                                title="Download Video Clean"
                              >
                                <Download size={12} />
                              </a>
                            </div>
                          )}

                          {/* GIF Strip */}
                          {selectedSessionPreview.files?.finalGif && (
                            <div className="p-2 bg-[#141E2A] rounded border border-gray-800 flex items-center justify-between">
                              <div className="min-w-0">
                                <span className="font-bold text-white text-[11px] truncate block">{selectedSessionPreview.files.finalGif}</span>
                                <span className="text-[9px] text-amber-400 font-semibold">Animasi GIF Loop</span>
                              </div>
                              <a
                                href={getAuthedMediaUrl(`/api/booth/session/${selectedSessionPreview.sessionId}/file/final/${selectedSessionPreview.files.finalGif}`)}
                                target="_blank"
                                download
                                className="p-1.5 bg-[#223751] hover:bg-[#304b70] text-[#FFD100] rounded"
                                title="Download GIF"
                              >
                                <Download size={12} />
                              </a>
                            </div>
                          )}
                        </div>
                      </div>

                      {/* 2. Raw Takes (Stills) */}
                      {selectedSessionPreview.files?.rawStills && selectedSessionPreview.files.rawStills.length > 0 && (
                        <div className="space-y-1.5">
                          <span className="text-[10px] font-bold text-[#FFD100] uppercase tracking-wider block">
                            Foto Satuan Mentah (Raw Takes)
                          </span>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                            {selectedSessionPreview.files.rawStills.map((still: string, idx: number) => {
                              const stillUrl = getAuthedMediaUrl(`/api/booth/session/${selectedSessionPreview.sessionId}/file/raw/${still}`);
                              return (
                                <div key={idx} className="bg-[#141E2A] rounded border border-gray-800 p-1 flex flex-col items-center">
                                  <img src={stillUrl} alt={still} className="w-full aspect-[4/3] object-cover rounded mb-1 bg-black" />
                                  <div className="w-full flex items-center justify-between text-[9px]">
                                    <span className="truncate text-gray-300 max-w-[50px]">{still}</span>
                                    <a href={stillUrl} download target="_blank" className="text-[#FFD100] hover:underline p-0.5">
                                      <Download size={10} />
                                    </a>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}

                      {/* 3. Raw Videos (Clips) */}
                      {selectedSessionPreview.files?.rawVideos && selectedSessionPreview.files.rawVideos.length > 0 && (
                        <div className="space-y-1.5">
                          <span className="text-[10px] font-bold text-[#FFD100] uppercase tracking-wider block">
                            Klip Video Satuan Mentah (Live Takes)
                          </span>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-1.5">
                            {selectedSessionPreview.files.rawVideos.map((vid: string, idx: number) => {
                              const vidUrl = getAuthedMediaUrl(`/api/booth/session/${selectedSessionPreview.sessionId}/file/raw/${vid}`);
                              return (
                                <div key={idx} className="bg-[#141E2A] rounded border border-gray-800 p-1 flex flex-col items-center">
                                  <video src={vidUrl} controls playsInline className="w-full aspect-[4/3] object-cover rounded mb-1 bg-black" />
                                  <div className="w-full flex items-center justify-between text-[9px]">
                                    <span className="truncate text-gray-300 max-w-[50px]">{vid}</span>
                                    <a href={vidUrl} download target="_blank" className="text-[#FFD100] hover:underline p-0.5">
                                      <Download size={10} />
                                    </a>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {/* Download Asset Button */}
                <div className="flex items-center justify-between text-xs font-mono pt-1">
                  <span className="text-gray-400">
                    {previewActiveTab === 'video' ? 'Strip Video MP4 30 FPS' : previewActiveTab === 'folder' ? 'Isi Folder Lengkap Sesi' : 'Hasil Cetak Strip 300 DPI'}
                  </span>
                  <a
                    href={
                      previewActiveTab === 'folder'
                        ? getAuthedMediaUrl(`/api/booth/session/${selectedSessionPreview.sessionId}/download-all`)
                        : getAuthedMediaUrl(
                            previewActiveTab === 'video'
                              ? selectedSessionPreview.videoUrl
                              : previewActiveTab === 'gif'
                              ? selectedSessionPreview.gifUrl
                              : selectedSessionPreview.stripUrl || selectedSessionPreview.thumbnailUrl
                          )
                    }
                    target="_blank"
                    download
                    className="text-[#5076AE] hover:underline flex items-center gap-1 font-semibold"
                  >
                    <Download size={13} />
                    <span>{previewActiveTab === 'folder' ? 'Unduh 1 Folder (ZIP)' : 'Download File'}</span>
                  </a>
                </div>
              </div>

              {/* Right Column: Leads, Specs, and Print Controller */}
              <div className="space-y-4 flex flex-col justify-between">
                <div className="space-y-4">
                  {/* Style Specs */}
                  <div className="p-4 bg-gray-50 rounded-xl border border-gray-100 text-xs font-mono space-y-2">
                    <span className="text-[10px] uppercase tracking-wider text-gray-400 block font-bold">
                      Spesifikasi Sesi
                    </span>
                    <div className="grid grid-cols-2 gap-2">
                      <div>
                        <span className="text-gray-400 block text-[10px]">Tata Letak (Layout)</span>
                        <span className="font-semibold text-gray-800">{selectedSessionPreview.layout}</span>
                      </div>
                      <div>
                        <span className="text-gray-400 block text-[10px]">Filter Efek Tone</span>
                        <span className="font-semibold text-gray-800">{selectedSessionPreview.filterType || 'Normal'}</span>
                      </div>
                      <div>
                        <span className="text-gray-400 block text-[10px]">Mode Photobooth</span>
                        <span className="font-semibold text-gray-800">{selectedSessionPreview.mode}</span>
                      </div>
                      <div>
                        <span className="text-gray-400 block text-[10px]">Status Claim QR</span>
                        <span
                          className={`font-semibold ${
                            selectedSessionPreview.isUnlocked ? 'text-emerald-700' : 'text-amber-700'
                          }`}
                        >
                          {selectedSessionPreview.isUnlocked ? 'Terklaim / Terbuka' : 'Belum Diklaim'}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Lead / Attendee Information */}
                  <div className="p-4 bg-white rounded-xl border border-gray-200 text-xs font-mono space-y-2 shadow-xs">
                    <span className="text-[10px] uppercase tracking-wider text-gray-400 block font-bold">
                      Data Peserta / Lead
                    </span>
                    {selectedSessionPreview.isUnlocked && selectedSessionPreview.lead ? (
                      <div className="space-y-1.5">
                        <div className="flex items-center justify-between">
                          <span className="text-gray-500">Nama Lengkap:</span>
                          <span className="font-bold text-[#223751]">{selectedSessionPreview.lead.name}</span>
                        </div>
                        <div className="flex items-center justify-between">
                          <span className="text-gray-500">No. WhatsApp:</span>
                          <a
                            href={`https://wa.me/${selectedSessionPreview.lead.phone.replace(/[^0-9]/g, '')}`}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="font-bold text-[#5076AE] hover:underline flex items-center gap-1"
                          >
                            <span>{selectedSessionPreview.lead.phone}</span>
                            <ExternalLink size={10} />
                          </a>
                        </div>
                        {selectedSessionPreview.lead.email && (
                          <div className="flex items-center justify-between">
                            <span className="text-gray-500">Email:</span>
                            <span className="text-gray-700">{selectedSessionPreview.lead.email}</span>
                          </div>
                        )}
                        {selectedSessionPreview.lead.gender && (
                          <div className="flex items-center justify-between">
                            <span className="text-gray-500">Gender:</span>
                            <span className="text-gray-700">{selectedSessionPreview.lead.gender}</span>
                          </div>
                        )}
                      </div>
                    ) : (
                      <div className="py-3 text-center text-gray-400 text-xs">
                        Peserta belum membuka / mengisi data formulir claim QR sesi ini.
                      </div>
                    )}
                  </div>

                  {/* Print Tracking & Action */}
                  <div className="p-4 bg-amber-50/60 rounded-xl border border-amber-200 text-xs font-mono space-y-3">
                    <div className="flex items-center justify-between">
                      <div>
                        <span className="text-[10px] uppercase tracking-wider text-amber-800 font-bold block">
                          Catatan Cetak Fisik
                        </span>
                        <span className="text-sm font-bold text-amber-950">
                          {selectedSessionPreview.printCount || 0} Kali Tercatat
                        </span>
                      </div>
                      <button
                        onClick={() => handleRecordReprint(selectedSessionPreview.sessionId)}
                        disabled={reprintingSessionId === selectedSessionPreview.sessionId}
                        className="px-3 py-1.5 bg-[#223751] hover:bg-[#304b70] text-white rounded-lg text-xs font-mono flex items-center gap-1.5 transition-colors disabled:opacity-50"
                      >
                        <Printer size={13} />
                        <span>Cetak Ulang (+1)</span>
                      </button>
                    </div>
                    <p className="text-[10px] text-amber-700 leading-relaxed">
                      Klik 'Cetak Ulang' untuk menambahkan counter cetak fisik photobooth untuk sesi ini.
                    </p>
                  </div>
                </div>

                {/* Footer Vault Link */}
                <div className="pt-4 border-t border-gray-100 flex items-center justify-between gap-3">
                  <div className="flex items-center gap-2">
                    <a
                      href={selectedSessionPreview.claimUrl || `/c/${selectedSessionPreview.sessionId}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="px-4 py-2 bg-[#FFD100] hover:bg-[#f5c225] text-[#223751] font-bold rounded-lg text-xs font-mono flex items-center gap-1.5 transition-colors shadow-xs"
                    >
                      <QrCode size={14} />
                      <span>Buka Vault QR Peserta</span>
                      <ArrowUpRight size={13} />
                    </a>

                    <a
                      href={`${API_BASE}/api/booth/session/${selectedSessionPreview.sessionId}/download-all`}
                      className="px-3.5 py-2 bg-[#223751] hover:bg-[#304b70] text-[#FFD100] font-bold rounded-lg text-xs font-mono flex items-center gap-1.5 transition-colors shadow-xs"
                      title="Unduh semua file dalam 1 arsip ZIP"
                    >
                      <FolderArchive size={14} />
                      <span>Unduh 1 Folder (ZIP)</span>
                    </a>
                  </div>

                  <button
                    onClick={() => setSelectedSessionPreview(null)}
                    className="px-4 py-2 bg-gray-100 hover:bg-gray-200 rounded-lg text-xs font-mono text-gray-700"
                  >
                    Tutup
                  </button>
                </div>
              </div>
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
