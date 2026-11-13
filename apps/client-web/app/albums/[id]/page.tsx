'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams, useRouter, useSearchParams } from 'next/navigation';
import {
  ArrowLeft,
  Users,
  Image as ImageIcon,
  UserPlus,
  Trash2,
  Lock,
  ShieldCheck,
  ShieldAlert,
  Download,
  Copy,
  Check,
  X,
  ExternalLink,
  ChevronRight,
  Sparkles,
} from 'lucide-react';
import Navbar from '../../../components/Navbar';
import UserAuthModal from '../../../components/UserAuthModal';
import CamBoothModal from '../../../components/CamBoothModal';
import { useLanguage } from '../../../components/LanguageProvider';
import {
  getSharedAlbumDetails,
  getSharedAlbumMedia,
  inviteSharedAlbumMember,
  listSharedAlbumInvitations,
  revokeSharedAlbumInvitation,
  acceptSharedAlbumInvitation,
  removeSharedAlbumMember,
  removeMediaFromSharedAlbum,
  deleteSharedAlbum,
  SharedAlbumItem,
  SharedAlbumMemberItem,
  SharedAlbumMediaItem,
  SharedAlbumInvitationItem,
  getAuthToken,
  getAuthUser,
  User,
} from '../../../lib/api';

export default function SharedAlbumDetailPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { t, language } = useLanguage();

  const albumId = Array.isArray(params.id) ? params.id[0] : (params.id as string);
  const inviteTokenParam = searchParams.get('invite');

  const [user, setUser] = useState<User | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showSelfieModal, setShowSelfieModal] = useState(false);

  const [album, setAlbum] = useState<
    (SharedAlbumItem & { currentUserRole: string; members: SharedAlbumMemberItem[] }) | null
  >(null);
  const [mediaItems, setMediaItems] = useState<SharedAlbumMediaItem[]>([]);
  const [hiddenRestrictedCount, setHiddenRestrictedCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Invitation acceptance prompt
  const [isAcceptingInvite, setIsAcceptingInvite] = useState(false);
  const [inviteAcceptSuccess, setInviteAcceptSuccess] = useState<string | null>(null);

  // Invite modal
  const [isInviteModalOpen, setIsInviteModalOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const [inviteRole, setInviteRole] = useState<'CONTRIBUTOR' | 'VIEWER'>('VIEWER');
  const [isInviting, setIsInviting] = useState(false);
  const [generatedInviteLink, setGeneratedInviteLink] = useState<string | null>(null);
  const [copiedLink, setCopiedLink] = useState(false);

  // Members modal
  const [isMembersModalOpen, setIsMembersModalOpen] = useState(false);
  const [pendingInvitations, setPendingInvitations] = useState<SharedAlbumInvitationItem[]>([]);

  // Photo lightbox
  const [selectedPhoto, setSelectedPhoto] = useState<SharedAlbumMediaItem | null>(null);

  useEffect(() => {
    setUser(getAuthUser());
    const onAuthChange = (e: any) => setUser(e.detail);
    window.addEventListener('auth-changed', onAuthChange);
    return () => window.removeEventListener('auth-changed', onAuthChange);
  }, []);

  useEffect(() => {
    loadData();
  }, [albumId]);

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const albumData = await getSharedAlbumDetails(albumId);
      setAlbum(albumData);

      const mediaData = await getSharedAlbumMedia(albumId);
      setMediaItems(mediaData.items);
      setHiddenRestrictedCount(mediaData.hiddenRestrictedCount || 0);
    } catch (err: any) {
      setError(err.message || 'Failed to load shared album');
    } finally {
      setLoading(false);
    }
  }

  async function handleAcceptInvite() {
    if (!inviteTokenParam) return;
    setIsAcceptingInvite(true);
    try {
      const res = await acceptSharedAlbumInvitation(albumId, inviteTokenParam);
      setInviteAcceptSuccess(res.message);
      await loadData();
    } catch (err: any) {
      alert(err.message || 'Gagal menerima undangan');
    } finally {
      setIsAcceptingInvite(false);
    }
  }

  async function handleCreateInvite(e: React.FormEvent) {
    e.preventDefault();
    if (!inviteEmail.trim()) return;
    setIsInviting(true);
    try {
      const res = await inviteSharedAlbumMember(albumId, {
        email: inviteEmail.trim(),
        role: inviteRole,
      });
      setGeneratedInviteLink(res.inviteLink || (res.invitation as any)?.inviteUrl || '');
      setInviteEmail('');
      await loadData();
    } catch (err: any) {
      alert(err.message || 'Gagal membuat tautan undangan');
    } finally {
      setIsInviting(false);
    }
  }

  function handleCopyInviteLink() {
    if (!generatedInviteLink) return;
    navigator.clipboard.writeText(generatedInviteLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  }

  async function openMembersModal() {
    setIsMembersModalOpen(true);
    try {
      const res = await listSharedAlbumInvitations(albumId);
      setPendingInvitations(res.invitations);
    } catch {}
  }

  async function handleRevokeInvite(inviteId: string) {
    if (!confirm(language === 'id' ? 'Cabut undangan ini?' : 'Revoke this invitation?')) return;
    try {
      await revokeSharedAlbumInvitation(albumId, inviteId);
      setPendingInvitations((prev) => prev.filter((i) => i.id !== inviteId));
    } catch (err: any) {
      alert(err.message || 'Failed to revoke invitation');
    }
  }

  async function handleRemoveMember(userId: string) {
    const isSelf = userId === album?.ownerId;
    if (isSelf) return;
    if (!confirm(language === 'id' ? 'Hapus anggota ini dari album?' : 'Remove this member from album?')) return;
    try {
      await removeSharedAlbumMember(albumId, userId);
      await loadData();
    } catch (err: any) {
      alert(err.message || 'Failed to remove member');
    }
  }

  async function handleRemoveMedia(mediaId: number) {
    if (!confirm(language === 'id' ? 'Hapus foto ini dari album bersama?' : 'Remove this photo from the album?'))
      return;
    try {
      await removeMediaFromSharedAlbum(albumId, mediaId);
      setMediaItems((prev) => prev.filter((m) => m.id !== mediaId));
    } catch (err: any) {
      alert(err.message || 'Failed to remove media');
    }
  }

  async function handleDeleteAlbum() {
    if (
      !confirm(
        language === 'id'
          ? 'Apakah Anda yakin ingin menghapus album ini? Semua anggota akan kehilangan akses.'
          : 'Are you sure you want to delete this album? All members will lose access.'
      )
    )
      return;
    try {
      await deleteSharedAlbum(albumId);
      router.push('/albums');
    } catch (err: any) {
      alert(err.message || 'Failed to delete album');
    }
  }

  return (
    <div className="min-h-screen bg-[#FFF5DC] text-[#233958] flex flex-col font-sans">
      {/* Universal PowerPlay Navbar */}
      <Navbar
        user={user}
        onOpenAuth={() => setShowAuthModal(true)}
        onOpenSelfie={() => setShowSelfieModal(true)}
      />

      {/* Breadcrumb Navigation */}
      <div className="border-b-2 border-[#233958] bg-[#FFF5DC]">
        <div className="max-w-7xl mx-auto px-6 py-3 flex items-center gap-2 text-xs font-mono text-[#233958]/70 overflow-x-auto">
          <Link href="/" className="hover:text-[#233958] font-bold transition-colors">
            {t('Home')}
          </Link>
          <ChevronRight size={13} className="text-[#233958]" />
          <Link href="/albums" className="hover:text-[#233958] font-bold transition-colors">
            {language === 'id' ? 'Album Bersama' : 'Shared Albums'}
          </Link>
          <ChevronRight size={13} className="text-[#233958]" />
          <span className="text-[#233958] font-black truncate">{album?.title || 'Detail Album'}</span>
        </div>
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        {/* Navigation & Back Link */}
        <Link
          href="/albums"
          className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-lg border-2 border-[#233958] bg-white text-[#233958] hover:bg-[#FFFDF7] font-mono text-xs font-black uppercase tracking-wider shadow-[2px_2px_0_#233958] transition-all mb-6"
        >
          <ArrowLeft size={14} />
          <span>{language === 'id' ? 'Kembali ke Semua Album' : 'Back to All Albums'}</span>
        </Link>

        {/* Invite Acceptance Prompt Banner */}
        {inviteTokenParam && (
          <div className="mb-6 p-4 rounded-2xl bg-[#FFCF36] border-2 border-[#233958] shadow-[3px_3px_0_#233958] flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <UserPlus className="text-[#233958] shrink-0" size={20} />
              <div>
                <p className="font-black text-sm text-[#233958]">
                  {language === 'id' ? 'Undangan Bergabung ke Album' : 'Invitation to Join Album'}
                </p>
                <p className="text-xs font-bold text-[#233958]/80">
                  {language === 'id'
                    ? 'Anda telah diundang untuk bergabung ke album ini. Klik tombol untuk mengonfirmasi akses Anda.'
                    : 'You have been invited to join this shared album. Click to confirm your membership.'}
                </p>
              </div>
            </div>
            <button
              onClick={handleAcceptInvite}
              disabled={isAcceptingInvite}
              className="px-5 py-2.5 rounded-xl bg-[#233958] hover:bg-[#1a2b40] text-[#FFCF36] border-2 border-[#233958] font-mono text-xs font-black uppercase tracking-wider shrink-0 transition-all shadow-[2px_2px_0_#233958]"
            >
              {isAcceptingInvite
                ? language === 'id'
                  ? 'Menerima...'
                  : 'Accepting...'
                : language === 'id'
                ? 'Terima Undangan'
                : 'Accept Invitation'}
            </button>
          </div>
        )}

        {inviteAcceptSuccess && (
          <div className="mb-6 p-4 rounded-xl bg-emerald-50 border-2 border-emerald-500 text-emerald-800 text-xs font-bold shadow-xs">
            {inviteAcceptSuccess}
          </div>
        )}

        {/* Loading State */}
        {loading && (
          <div className="text-center py-24">
            <div className="inline-block w-10 h-10 border-4 border-[#233958] border-t-[#FFCF36] rounded-full animate-spin" />
            <p className="mt-3 text-xs font-mono font-bold uppercase tracking-wider text-[#233958]">
              {language === 'id' ? 'Memuat detail album...' : 'Loading album details...'}
            </p>
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <div className="p-8 bg-white rounded-3xl border-2 sm:border-3 border-[#233958] shadow-[6px_6px_0_#233958] text-center max-w-lg mx-auto">
            <div className="w-14 h-14 rounded-2xl bg-rose-100 border-2 border-rose-600 text-rose-600 flex items-center justify-center mx-auto mb-4 shadow-[2px_2px_0_#233958]">
              <Lock size={28} />
            </div>
            <h2 className="text-xl font-black text-[#233958]">
              {language === 'id' ? 'Akses Ditolak' : 'Access Restricted'}
            </h2>
            <p className="mt-2 text-xs font-bold text-[#233958]/70">{error}</p>
            <Link
              href="/albums"
              className="mt-5 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#233958] text-[#FFCF36] border-2 border-[#233958] font-mono text-xs font-black uppercase tracking-wider shadow-[2px_2px_0_#233958]"
            >
              {language === 'id' ? 'Kembali ke Album' : 'Back to Albums'}
            </Link>
          </div>
        )}

        {/* Album Header */}
        {!loading && !error && album && (
          <>
            <div className="bg-white rounded-3xl border-2 sm:border-3 border-[#233958] p-6 sm:p-8 shadow-[6px_6px_0_#233958]">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-[10px] font-mono font-black uppercase px-2.5 py-0.5 rounded-full bg-[#FFCF36] border border-[#233958] text-[#233958] shadow-xs">
                      {album.currentUserRole === 'OWNER'
                        ? language === 'id'
                          ? 'Pemilik'
                          : 'Owner'
                        : album.currentUserRole === 'CONTRIBUTOR'
                        ? language === 'id'
                          ? 'Kontributor'
                          : 'Contributor'
                        : language === 'id'
                        ? 'Penonton'
                        : 'Viewer'}
                    </span>
                    <span className="text-xs font-bold text-[#233958]/70">
                      {language === 'id' ? 'Dibuat oleh' : 'Curated by'} <strong>{album.owner.name}</strong>
                    </span>
                  </div>

                  <h1 className="text-2xl sm:text-4xl font-black text-[#233958] tracking-tight">
                    {album.title}
                  </h1>

                  {album.description && (
                    <p className="mt-2 text-xs sm:text-sm text-[#233958]/80 font-bold max-w-2xl leading-relaxed">
                      {album.description}
                    </p>
                  )}

                  <div className="mt-4 flex items-center gap-4 text-xs font-mono font-bold text-[#233958]/80">
                    <span className="flex items-center gap-1.5">
                      <ImageIcon size={14} className="text-[#233958]" />
                      {mediaItems.length} {language === 'id' ? 'foto tersedia' : 'photos available'}
                    </span>
                    <button
                      onClick={openMembersModal}
                      className="flex items-center gap-1.5 hover:text-[#AD294F] underline underline-offset-4 decoration-2"
                    >
                      <Users size={14} className="text-[#233958]" />
                      {album.members.length} {language === 'id' ? 'anggota' : 'members'}
                    </button>
                  </div>
                </div>

                {/* Actions Toolbar */}
                <div className="flex flex-wrap items-center gap-2.5 shrink-0">
                  {album.currentUserRole === 'OWNER' && (
                    <>
                      <button
                        onClick={() => {
                          setGeneratedInviteLink(null);
                          setIsInviteModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#233958] hover:bg-[#1a2b40] text-[#FFCF36] border-2 border-[#233958] font-mono text-xs font-black uppercase tracking-wider shadow-[3px_3px_0_#233958] transition-all"
                      >
                        <UserPlus size={14} />
                        <span>{language === 'id' ? 'Undang Anggota' : 'Invite Member'}</span>
                      </button>

                      <button
                        onClick={openMembersModal}
                        className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-white hover:bg-[#FFFDF7] text-[#233958] border-2 border-[#233958] font-mono text-xs font-black uppercase tracking-wider shadow-[2px_2px_0_#233958] transition-all"
                      >
                        <Users size={14} />
                        <span>{language === 'id' ? 'Kelola Anggota' : 'Manage Members'}</span>
                      </button>

                      <button
                        onClick={handleDeleteAlbum}
                        className="p-2.5 rounded-xl text-red-600 border-2 border-red-500 bg-red-50 hover:bg-red-100 shadow-[2px_2px_0_#ef4444] transition-all"
                        title={language === 'id' ? 'Hapus Album' : 'Delete Album'}
                      >
                        <Trash2 size={16} />
                      </button>
                    </>
                  )}
                </div>
              </div>

              {/* Privacy Isolation Notice */}
              {hiddenRestrictedCount > 0 && (
                <div className="mt-6 p-4 rounded-2xl bg-[#FFF5DC] border-2 border-[#233958] flex items-start gap-3 shadow-2xs">
                  <ShieldAlert className="text-[#233958] shrink-0 mt-0.5" size={18} />
                  <div className="text-xs text-[#233958] leading-relaxed">
                    <p className="font-black">
                      {language === 'id'
                        ? `${hiddenRestrictedCount} foto disembunyikan untuk menjaga privasi acara.`
                        : `${hiddenRestrictedCount} photos are hidden to preserve event privacy.`}
                    </p>
                    <p className="mt-0.5 font-bold text-[#233958]/70">
                      {language === 'id'
                        ? 'Foto tersebut berasal dari acara privat atau khusus undangan yang memerlukan keanggotaan terverifikasi pada acara aslinya.'
                        : 'These photos originate from private or invited-only events that require verified membership in the source event.'}
                    </p>
                  </div>
                </div>
              )}
            </div>

            {/* Photo Gallery Grid */}
            <div className="mt-8">
              {mediaItems.length === 0 ? (
                <div className="text-center py-16 bg-white rounded-3xl border-2 sm:border-3 border-[#233958] shadow-[6px_6px_0_#233958] p-8 max-w-xl mx-auto">
                  <div className="w-16 h-16 rounded-2xl bg-[#FFCF36] border-2 border-[#233958] text-[#233958] flex items-center justify-center mx-auto mb-4 shadow-[3px_3px_0_#233958]">
                    <ImageIcon size={32} />
                  </div>
                  <h3 className="text-lg font-black text-[#233958]">
                    {language === 'id' ? 'Belum Ada Foto di Album Ini' : 'No Photos in This Album Yet'}
                  </h3>
                  <p className="mt-2 text-xs font-bold text-[#233958]/70 max-w-sm mx-auto leading-relaxed">
                    {language === 'id'
                      ? 'Pemilik atau kontributor dapat menambahkan foto favorit dari galeri acara yang mereka ikuti.'
                      : 'The owner or contributors can add favorite photos from events they participate in.'}
                  </p>
                </div>
              ) : (
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                  {mediaItems.map((photo) => {
                    const canRemove =
                      album.currentUserRole === 'OWNER' ||
                      (album.currentUserRole === 'CONTRIBUTOR' &&
                        photo.addedByUser?.id === album.ownerId);

                    return (
                      <div
                        key={photo.id}
                        className="group relative bg-white rounded-2xl border-2 border-[#233958] overflow-hidden shadow-[3px_3px_0_#233958] hover:shadow-[5px_5px_0_#233958] hover:-translate-y-0.5 transition-all flex flex-col"
                      >
                        <div
                          onClick={() => setSelectedPhoto(photo)}
                          className="aspect-square bg-[#FFF5DC] overflow-hidden cursor-pointer"
                        >
                          <img
                            src={photo.thumbnailUrl || photo.previewUrl || ''}
                            alt={photo.eventTitle || 'Photo'}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            loading="lazy"
                          />
                        </div>

                        <div className="p-3 flex items-center justify-between text-xs font-mono font-bold text-[#233958] border-t-2 border-[#233958]">
                          <span className="truncate max-w-[120px] font-black">
                            {photo.eventTitle || 'Acara'}
                          </span>

                          {canRemove && (
                            <button
                              onClick={() => handleRemoveMedia(photo.id)}
                              className="text-red-600 hover:text-red-800 p-1 rounded hover:bg-red-50 transition-colors"
                              title={language === 'id' ? 'Hapus foto dari album' : 'Remove from album'}
                            >
                              <Trash2 size={14} />
                            </button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Photo Preview Lightbox Modal */}
            {selectedPhoto && (
              <div
                className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-xs animate-in fade-in duration-150"
                onClick={() => setSelectedPhoto(null)}
              >
                <div
                  className="relative max-w-3xl max-h-[90vh] bg-white rounded-3xl overflow-hidden shadow-[8px_8px_0_#233958] border-2 sm:border-3 border-[#233958] flex flex-col"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    onClick={() => setSelectedPhoto(null)}
                    className="absolute top-3 right-3 z-10 w-8 h-8 rounded-full bg-black/60 hover:bg-black text-white flex items-center justify-center transition-colors"
                  >
                    <X size={16} />
                  </button>

                  <div className="flex-1 bg-black flex items-center justify-center overflow-hidden">
                    <img
                      src={selectedPhoto.previewUrl || selectedPhoto.thumbnailUrl || ''}
                      alt={selectedPhoto.eventTitle || 'Photo'}
                      className="max-h-[70vh] w-auto object-contain"
                    />
                  </div>

                  <div className="p-4 bg-white border-t-2 border-[#233958] flex items-center justify-between">
                    <div>
                      <p className="font-black text-sm text-[#233958]">
                        {selectedPhoto.eventTitle || 'Event Photo'}
                      </p>
                      <p className="text-[10px] font-mono text-[#233958]/70">
                        ID: {selectedPhoto.id}
                      </p>
                    </div>

                    <a
                      href={selectedPhoto.previewUrl || selectedPhoto.thumbnailUrl || '#'}
                      download={`album-photo-${String(selectedPhoto.id)}.jpg`}
                      className="inline-flex items-center gap-1.5 px-4 py-2 bg-[#233958] hover:bg-[#1a2b40] text-[#FFCF36] border-2 border-[#233958] rounded-xl font-mono text-xs font-black uppercase tracking-wider shadow-[2px_2px_0_#233958] transition-all"
                    >
                      <Download size={14} />
                      <span>{language === 'id' ? 'Unduh Foto' : 'Download Photo'}</span>
                    </a>
                  </div>
                </div>
              </div>
            )}

            {/* Invite Modal */}
            {isInviteModalOpen && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
                <div className="bg-white rounded-3xl shadow-[8px_8px_0_#233958] border-2 sm:border-3 border-[#233958] max-w-lg w-full p-6 sm:p-7 animate-in fade-in zoom-in-95 duration-150">
                  <div className="flex items-center justify-between pb-3 border-b-2 border-[#233958]/15">
                    <h3 className="font-black text-lg text-[#233958]">
                      {language === 'id' ? 'Undang Anggota ke Album' : 'Invite Member to Album'}
                    </h3>
                    <button
                      onClick={() => setIsInviteModalOpen(false)}
                      className="text-[#233958]/70 hover:text-[#233958]"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  {!generatedInviteLink ? (
                    <form onSubmit={handleCreateInvite} className="mt-4 space-y-4">
                      <div>
                        <label className="block text-xs font-black text-[#233958] mb-1 uppercase tracking-wide">
                          {language === 'id' ? 'Alamat Email Penerima *' : 'Recipient Email Address *'}
                        </label>
                        <input
                          type="email"
                          required
                          value={inviteEmail}
                          onChange={(e) => setInviteEmail(e.target.value)}
                          placeholder="teman@example.com"
                          className="w-full px-3.5 py-2.5 text-xs font-bold rounded-xl border-2 border-[#233958] bg-white text-[#233958] placeholder-[#233958]/40 focus:outline-none focus:shadow-[2px_2px_0_#233958]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-black text-[#233958] mb-1 uppercase tracking-wide">
                          {language === 'id' ? 'Peran Akses' : 'Access Role'}
                        </label>
                        <select
                          value={inviteRole}
                          onChange={(e) => setInviteRole(e.target.value as any)}
                          className="w-full px-3.5 py-2.5 text-xs font-bold rounded-xl border-2 border-[#233958] bg-white text-[#233958] focus:outline-none focus:shadow-[2px_2px_0_#233958]"
                        >
                          <option value="VIEWER">
                            {language === 'id' ? 'Penonton (Hanya Lihat & Unduh)' : 'Viewer (View & Download Only)'}
                          </option>
                          <option value="CONTRIBUTOR">
                            {language === 'id' ? 'Kontributor (Bisa Tambah Foto)' : 'Contributor (Can Add Photos)'}
                          </option>
                        </select>
                      </div>

                      <div className="p-3.5 rounded-xl bg-[#FFF5DC] border-2 border-[#233958]/20 text-xs font-bold text-[#233958]/80 leading-relaxed flex items-start gap-2.5">
                        <ShieldCheck size={16} className="text-[#233958] shrink-0 mt-0.5" />
                        <span>
                          {language === 'id'
                            ? 'Tautan undangan hanya dapat diklaim oleh pemilik alamat email di atas untuk mencegah pembagian tidak sah.'
                            : 'The invite link can strictly only be claimed by the recipient email above to prevent forwarded abuse.'}
                        </span>
                      </div>

                      <div className="flex items-center justify-end gap-3 pt-4 border-t-2 border-[#233958]/15">
                        <button
                          type="button"
                          onClick={() => setIsInviteModalOpen(false)}
                          className="px-4 py-2 text-xs font-mono font-black uppercase tracking-wider text-[#233958] hover:bg-[#FFF5DC] rounded-xl border-2 border-transparent hover:border-[#233958] transition-all"
                        >
                          {language === 'id' ? 'Batal' : 'Cancel'}
                        </button>
                        <button
                          type="submit"
                          disabled={isInviting || !inviteEmail.trim()}
                          className="px-6 py-2.5 text-xs font-mono font-black uppercase tracking-wider text-[#FFCF36] bg-[#233958] hover:bg-[#1a2b40] rounded-xl border-2 border-[#233958] shadow-[3px_3px_0_#233958] transition-all disabled:opacity-50"
                        >
                          {isInviting
                            ? language === 'id'
                              ? 'Membuat Tautan...'
                              : 'Generating...'
                            : language === 'id'
                            ? 'Buat Undangan'
                            : 'Generate Invitation'}
                        </button>
                      </div>
                    </form>
                  ) : (
                    <div className="mt-4 space-y-4">
                      <div className="p-3.5 bg-emerald-50 border-2 border-emerald-400 rounded-xl text-xs font-bold text-emerald-900 shadow-2xs">
                        {language === 'id'
                          ? 'Undangan berhasil dibuat! Bagikan tautan berikut kepada penerima:'
                          : 'Invitation created successfully! Share the link below with the recipient:'}
                      </div>

                      <div className="flex items-center gap-2 p-2.5 bg-[#FFF5DC] border-2 border-[#233958] rounded-xl shadow-inner">
                        <input
                          type="text"
                          readOnly
                          value={generatedInviteLink}
                          className="bg-transparent text-xs text-[#233958] flex-1 outline-none font-mono font-bold"
                        />
                        <button
                          onClick={handleCopyInviteLink}
                          className="px-3.5 py-1.5 bg-[#233958] text-[#FFCF36] border border-[#233958] rounded-lg text-xs font-mono font-black uppercase tracking-wider flex items-center gap-1.5 shrink-0 shadow-xs hover:bg-[#1a2b40] transition-colors"
                        >
                          {copiedLink ? <Check size={13} /> : <Copy size={13} />}
                          <span>{copiedLink ? (language === 'id' ? 'Tersalin' : 'Copied') : language === 'id' ? 'Salin' : 'Copy'}</span>
                        </button>
                      </div>

                      <button
                        onClick={() => {
                          setGeneratedInviteLink(null);
                          setIsInviteModalOpen(false);
                        }}
                        className="w-full py-2.5 bg-[#233958] text-[#FFCF36] border-2 border-[#233958] rounded-xl font-mono text-xs font-black uppercase tracking-wider shadow-[2px_2px_0_#233958] transition-all"
                      >
                        {language === 'id' ? 'Selesai' : 'Done'}
                      </button>
                    </div>
                  )}
                </div>
              </div>
            )}

            {/* Manage Members Modal */}
            {isMembersModalOpen && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
                <div className="bg-white rounded-3xl shadow-[8px_8px_0_#233958] border-2 sm:border-3 border-[#233958] max-w-lg w-full p-6 sm:p-7 animate-in fade-in zoom-in-95 duration-150">
                  <div className="flex items-center justify-between pb-3 border-b-2 border-[#233958]/15">
                    <h3 className="font-black text-lg text-[#233958]">
                      {language === 'id' ? 'Daftar Anggota Album' : 'Album Members'}
                    </h3>
                    <button
                      onClick={() => setIsMembersModalOpen(false)}
                      className="text-[#233958]/70 hover:text-[#233958]"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div className="mt-4 max-h-80 overflow-y-auto space-y-2.5 pr-1">
                    {album.members.map((member) => {
                      const isOwner = member.role === 'OWNER';
                      const canRemove = album.currentUserRole === 'OWNER' && !isOwner;

                      return (
                        <div
                          key={member.id}
                          className="p-3 bg-[#FFFDF7] border-2 border-[#233958] rounded-xl flex items-center justify-between gap-3 text-xs shadow-2xs"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="w-8 h-8 rounded-full bg-[#233958] text-[#FFCF36] border border-[#233958] flex items-center justify-center font-mono font-black text-xs">
                              {member.user.name.charAt(0).toUpperCase()}
                            </span>
                            <div>
                              <p className="font-black text-[#233958]">{member.user.name}</p>
                              <p className="text-[11px] font-mono font-bold text-[#233958]/60">{member.user.email}</p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <span className="px-2.5 py-0.5 rounded-full text-[10px] font-mono font-black uppercase bg-[#FFCF36] border border-[#233958] text-[#233958]">
                              {member.role}
                            </span>

                            {canRemove && (
                              <button
                                onClick={() => handleRemoveMember(member.userId)}
                                className="text-red-600 hover:text-red-800 p-1.5 rounded-lg border border-red-300 hover:bg-red-50 transition-colors"
                                title={language === 'id' ? 'Hapus Anggota' : 'Remove Member'}
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Pending Invitations (Owner Only) */}
                  {album.currentUserRole === 'OWNER' && pendingInvitations.length > 0 && (
                    <div className="mt-6 pt-4 border-t-2 border-[#233958]/15">
                      <h4 className="font-black text-xs uppercase tracking-wider text-[#233958] mb-2 font-mono">
                        {language === 'id' ? 'Undangan Menunggu Konfirmasi' : 'Pending Invitations'}
                      </h4>
                      <div className="space-y-2 max-h-36 overflow-y-auto">
                        {pendingInvitations.map((inv) => (
                          <div
                            key={inv.id}
                            className="p-2.5 bg-[#FFF5DC] border-2 border-[#233958]/30 rounded-xl flex items-center justify-between text-xs"
                          >
                            <div>
                              <p className="font-black text-[#233958]">{inv.email}</p>
                              <p className="text-[10px] font-mono text-[#233958]/70">
                                {inv.role} ·{' '}
                                {language === 'id' ? 'Kedaluwarsa' : 'Expires'}{' '}
                                {new Date(inv.expiresAt).toLocaleDateString()}
                              </p>
                            </div>
                            <button
                              onClick={() => handleRevokeInvite(inv.id)}
                              className="text-red-600 hover:text-red-800 font-mono text-[10px] font-black uppercase px-2 py-1 rounded-lg border border-red-400 bg-white"
                            >
                              {language === 'id' ? 'Cabut' : 'Revoke'}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="mt-6 pt-3 border-t-2 border-[#233958]/15 flex justify-end">
                    <button
                      onClick={() => setIsMembersModalOpen(false)}
                      className="px-5 py-2 bg-[#233958] text-[#FFCF36] border-2 border-[#233958] font-mono text-xs font-black uppercase tracking-wider rounded-xl shadow-[2px_2px_0_#233958]"
                    >
                      {language === 'id' ? 'Tutup' : 'Close'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </main>

      {/* Auth & Selfie Modals for Navbar */}
      <UserAuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onSuccess={() => {
          setShowAuthModal(false);
          setUser(getAuthUser());
        }}
      />
      <CamBoothModal
        isOpen={showSelfieModal}
        onClose={() => setShowSelfieModal(false)}
        user={user}
      />
    </div>
  );
}
