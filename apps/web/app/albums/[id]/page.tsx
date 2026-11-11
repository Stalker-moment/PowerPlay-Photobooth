'use client';

import { useEffect, useState } from 'react';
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
} from 'lucide-react';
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
} from '../../../lib/api';

export default function SharedAlbumDetailPage() {
  const params = useParams();
  const searchParams = useSearchParams();
  const router = useRouter();
  const { t, language } = useLanguage();

  const albumId = Array.isArray(params.id) ? params.id[0] : (params.id as string);
  const inviteTokenParam = searchParams.get('invite');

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

  // Selected photo for preview
  const [selectedPhoto, setSelectedPhoto] = useState<SharedAlbumMediaItem | null>(null);

  const token = typeof window !== 'undefined' ? getAuthToken() : null;

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    loadData();
  }, [albumId, token]);

  async function loadData() {
    setLoading(true);
    setError(null);
    try {
      const [albumData, mediaData] = await Promise.all([
        getSharedAlbumDetails(albumId),
        getSharedAlbumMedia(albumId),
      ]);
      setAlbum(albumData);
      setMediaItems(mediaData.items);
      setHiddenRestrictedCount(mediaData.hiddenRestrictedCount);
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
      router.replace(`/albums/${albumId}`);
    } catch (err: any) {
      setError(err.message || 'Failed to accept invitation');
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
      const fullLink = `${window.location.origin}${res.inviteLink}`;
      setGeneratedInviteLink(fullLink);
      setInviteEmail('');
    } catch (err: any) {
      alert(err.message || 'Failed to create invitation');
    } finally {
      setIsInviting(false);
    }
  }

  async function handleCopyInviteLink() {
    if (!generatedInviteLink) return;
    await navigator.clipboard.writeText(generatedInviteLink);
    setCopiedLink(true);
    setTimeout(() => setCopiedLink(false), 2000);
  }

  async function openMembersModal() {
    setIsMembersModalOpen(true);
    try {
      const res = await listSharedAlbumInvitations(albumId);
      setPendingInvitations(res.invitations);
    } catch {
      // Ignored if not owner
    }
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
    if (!confirm(language === 'id' ? 'Hapus foto dari album ini?' : 'Remove photo from this album?')) return;
    try {
      await removeMediaFromSharedAlbum(albumId, mediaId);
      setMediaItems((prev) => prev.filter((m) => m.id !== mediaId));
    } catch (err: any) {
      alert(err.message || 'Failed to remove photo');
    }
  }

  async function handleDeleteAlbum() {
    if (!confirm(language === 'id' ? 'Apakah Anda yakin ingin menghapus album ini?' : 'Are you sure you want to delete this album?')) return;
    try {
      await deleteSharedAlbum(albumId);
      router.push('/albums');
    } catch (err: any) {
      alert(err.message || 'Failed to delete album');
    }
  }

  return (
    <main className="min-h-screen bg-[#F3F7FC] text-[#223751] px-4 sm:px-6 lg:px-8 py-8">
      <div className="max-w-6xl mx-auto">
        {/* Navigation & Breadcrumb */}
        <div className="flex items-center justify-between pb-4">
          <Link
            href="/albums"
            className="inline-flex items-center gap-2 text-xs font-semibold text-[#5076AE] hover:text-[#223751] transition-colors"
          >
            <ArrowLeft size={14} />
            {language === 'id' ? 'Kembali ke Semua Album' : 'Back to All Albums'}
          </Link>
        </div>

        {/* Invite Acceptance Prompt Banner */}
        {inviteTokenParam && (
          <div className="mb-6 p-4 rounded-2xl bg-amber-50 border border-amber-200 flex flex-col sm:flex-row sm:items-center justify-between gap-4">
            <div className="flex items-center gap-3">
              <UserPlus className="text-amber-700 shrink-0" size={20} />
              <div>
                <p className="font-bold text-sm text-amber-900">
                  {language === 'id' ? 'Undangan Bergabung ke Album' : 'Invitation to Join Album'}
                </p>
                <p className="text-xs text-amber-800">
                  {language === 'id'
                    ? 'Anda telah diundang untuk bergabung ke album ini. Klik tombol untuk mengonfirmasi akses Anda.'
                    : 'You have been invited to join this shared album. Click to confirm your membership.'}
                </p>
              </div>
            </div>
            <button
              onClick={handleAcceptInvite}
              disabled={isAcceptingInvite}
              className="px-4 py-2 rounded-xl bg-amber-700 hover:bg-amber-800 text-white text-xs font-semibold shrink-0 transition-colors"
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
          <div className="mb-6 p-4 rounded-xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs">
            {inviteAcceptSuccess}
          </div>
        )}

        {/* Loading State */}
        {loading && (
          <div className="text-center py-24">
            <div className="inline-block w-8 h-8 border-3 border-[#3E6399] border-t-transparent rounded-full animate-spin" />
            <p className="mt-3 text-sm text-[#5076AE]">
              {language === 'id' ? 'Memuat detail album...' : 'Loading album details...'}
            </p>
          </div>
        )}

        {/* Error State */}
        {!loading && error && (
          <div className="p-8 bg-white rounded-2xl border border-red-200 text-center max-w-lg mx-auto">
            <Lock size={36} className="mx-auto text-red-500 mb-3" />
            <h2 className="text-lg font-bold text-red-900">
              {language === 'id' ? 'Akses Ditolak' : 'Access Restricted'}
            </h2>
            <p className="mt-1 text-xs text-red-700">{error}</p>
            <Link
              href="/albums"
              className="mt-5 inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-[#3E6399] text-white text-xs font-semibold"
            >
              {language === 'id' ? 'Kembali ke Album' : 'Back to Albums'}
            </Link>
          </div>
        )}

        {/* Album Header */}
        {!loading && !error && album && (
          <>
            <div className="bg-white rounded-2xl border border-[#DDE7F3] p-6 sm:p-8 shadow-xs">
              <div className="flex flex-col md:flex-row md:items-start justify-between gap-6">
                <div>
                  <div className="flex items-center gap-2 mb-2">
                    <span className="text-xs font-semibold px-2.5 py-0.5 rounded-full bg-[#E3EDF8] text-[#3E6399]">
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
                    <span className="text-xs text-[#5076AE]">
                      {language === 'id' ? 'Dibuat oleh' : 'Curated by'} {album.owner.name}
                    </span>
                  </div>

                  <h1 className="text-2xl sm:text-3xl font-extrabold text-[#223751] tracking-tight">
                    {album.title}
                  </h1>

                  {album.description && (
                    <p className="mt-2 text-sm text-[#5076AE] max-w-2xl">{album.description}</p>
                  )}

                  <div className="mt-4 flex items-center gap-4 text-xs font-semibold text-[#5076AE]">
                    <span className="flex items-center gap-1.5">
                      <ImageIcon size={14} />
                      {mediaItems.length} {language === 'id' ? 'foto tersedia' : 'photos available'}
                    </span>
                    <button
                      onClick={openMembersModal}
                      className="flex items-center gap-1.5 hover:text-[#3E6399] underline underline-offset-2"
                    >
                      <Users size={14} />
                      {album.members.length} {language === 'id' ? 'anggota' : 'members'}
                    </button>
                  </div>
                </div>

                {/* Actions Toolbar */}
                <div className="flex flex-wrap items-center gap-2 shrink-0">
                  {album.currentUserRole === 'OWNER' && (
                    <>
                      <button
                        onClick={() => {
                          setGeneratedInviteLink(null);
                          setIsInviteModalOpen(true);
                        }}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#3E6399] hover:bg-[#2F4D77] text-white text-xs font-semibold shadow-xs transition-colors"
                      >
                        <UserPlus size={14} />
                        {language === 'id' ? 'Undang Anggota' : 'Invite Member'}
                      </button>

                      <button
                        onClick={openMembersModal}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl bg-[#F0F4FA] hover:bg-[#E2EAF4] text-[#223751] text-xs font-semibold transition-colors"
                      >
                        <Users size={14} />
                        {language === 'id' ? 'Kelola Anggota' : 'Manage Members'}
                      </button>

                      <button
                        onClick={handleDeleteAlbum}
                        className="p-2 rounded-xl text-red-600 hover:bg-red-50 transition-colors"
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
                <div className="mt-6 p-4 rounded-xl bg-blue-50 border border-blue-200 flex items-start gap-3">
                  <ShieldAlert className="text-blue-700 shrink-0 mt-0.5" size={18} />
                  <div className="text-xs text-blue-900">
                    <p className="font-semibold">
                      {language === 'id'
                        ? `${hiddenRestrictedCount} foto disembunyikan untuk menjaga privasi acara.`
                        : `${hiddenRestrictedCount} photos are hidden to preserve event privacy.`}
                    </p>
                    <p className="mt-0.5 text-blue-700">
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
                <div className="text-center py-16 bg-white rounded-2xl border border-[#DDE7F3] p-8">
                  <ImageIcon size={40} className="mx-auto text-[#5076AE]/60 mb-2" />
                  <h3 className="text-base font-bold text-[#223751]">
                    {language === 'id' ? 'Belum Ada Foto di Album Ini' : 'No Photos in This Album Yet'}
                  </h3>
                  <p className="mt-1 text-xs text-[#5076AE] max-w-sm mx-auto">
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
                        className="group relative bg-white rounded-xl border border-[#DDE7F3] overflow-hidden shadow-2xs hover:shadow-md transition-all flex flex-col"
                      >
                        <div
                          onClick={() => setSelectedPhoto(photo)}
                          className="aspect-square bg-[#EAF0F8] overflow-hidden cursor-pointer"
                        >
                          <img
                            src={photo.thumbnailUrl || photo.previewUrl || ''}
                            alt={photo.eventTitle || 'Photo'}
                            className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                            loading="lazy"
                          />
                        </div>

                        <div className="p-2.5 flex items-center justify-between text-2xs text-[#5076AE]">
                          <span className="truncate max-w-[120px] font-medium text-[#223751]">
                            {photo.eventTitle || 'Acara'}
                          </span>

                          {canRemove && (
                            <button
                              onClick={() => handleRemoveMedia(photo.id)}
                              className="text-red-500 hover:text-red-700 p-1 rounded hover:bg-red-50 transition-colors"
                              title={language === 'id' ? 'Hapus foto dari album' : 'Remove from album'}
                            >
                              <Trash2 size={13} />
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
                className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/80 backdrop-blur-xs"
                onClick={() => setSelectedPhoto(null)}
              >
                <div
                  className="relative max-w-3xl max-h-[90vh] bg-white rounded-2xl overflow-hidden shadow-2xl flex flex-col"
                  onClick={(e) => e.stopPropagation()}
                >
                  <button
                    onClick={() => setSelectedPhoto(null)}
                    className="absolute top-3 right-3 p-2 bg-black/50 hover:bg-black/70 text-white rounded-full transition-colors z-10"
                  >
                    <X size={16} />
                  </button>

                  <div className="flex-1 bg-black flex items-center justify-center overflow-hidden">
                    <img
                      src={selectedPhoto.previewUrl || selectedPhoto.thumbnailUrl}
                      alt="Full Preview"
                      className="max-h-[75vh] w-auto object-contain"
                    />
                  </div>

                  <div className="p-4 bg-white flex items-center justify-between border-t border-[#DDE7F3]">
                    <div>
                      <h4 className="text-sm font-bold text-[#223751]">
                        {selectedPhoto.eventTitle || 'Foto Bersama'}
                      </h4>
                      <p className="text-xs text-[#5076AE]">
                        {language === 'id' ? 'Ditambahkan oleh' : 'Added by'}{' '}
                        {selectedPhoto.addedByUser?.name || 'Anggota'}
                      </p>
                    </div>

                    <a
                      href={selectedPhoto.previewUrl || selectedPhoto.thumbnailUrl}
                      download
                      className="inline-flex items-center gap-1.5 px-3 py-1.5 bg-[#3E6399] hover:bg-[#2F4D77] text-white text-xs font-semibold rounded-lg transition-colors"
                    >
                      <Download size={13} />
                      {language === 'id' ? 'Unduh Foto' : 'Download Photo'}
                    </a>
                  </div>
                </div>
              </div>
            )}

            {/* Invite Modal */}
            {isInviteModalOpen && (
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
                <div className="bg-white rounded-2xl shadow-xl border border-[#DDE7F3] max-w-md w-full p-6 animate-in fade-in zoom-in-95 duration-150">
                  <div className="flex items-center justify-between pb-3 border-b border-[#F0F4FA]">
                    <h3 className="font-bold text-base text-[#223751]">
                      {language === 'id' ? 'Undang Anggota ke Album' : 'Invite Member to Album'}
                    </h3>
                    <button
                      onClick={() => setIsInviteModalOpen(false)}
                      className="text-[#5076AE] hover:text-[#223751]"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  {!generatedInviteLink ? (
                    <form onSubmit={handleCreateInvite} className="mt-4 space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-[#223751] mb-1">
                          {language === 'id' ? 'Alamat Email Penerima *' : 'Recipient Email Address *'}
                        </label>
                        <input
                          type="email"
                          required
                          value={inviteEmail}
                          onChange={(e) => setInviteEmail(e.target.value)}
                          placeholder="teman@example.com"
                          className="w-full px-3 py-2 text-sm rounded-xl border border-[#DDE7F3] bg-[#F9FBFE] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#3E6399]"
                        />
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#223751] mb-1">
                          {language === 'id' ? 'Peran Akses' : 'Access Role'}
                        </label>
                        <select
                          value={inviteRole}
                          onChange={(e) => setInviteRole(e.target.value as any)}
                          className="w-full px-3 py-2 text-sm rounded-xl border border-[#DDE7F3] bg-[#F9FBFE] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#3E6399]"
                        >
                          <option value="VIEWER">
                            {language === 'id' ? 'Penonton (Hanya Lihat & Unduh)' : 'Viewer (View & Download Only)'}
                          </option>
                          <option value="CONTRIBUTOR">
                            {language === 'id' ? 'Kontributor (Bisa Tambah Foto)' : 'Contributor (Can Add Photos)'}
                          </option>
                        </select>
                      </div>

                      <div className="p-3 rounded-xl bg-[#F3F7FC] border border-[#DDE7F3] text-2xs text-[#5076AE] flex items-start gap-2">
                        <ShieldCheck size={14} className="text-[#3E6399] shrink-0 mt-0.5" />
                        <span>
                          {language === 'id'
                            ? 'Tautan undangan hanya dapat diklaim oleh pemilik alamat email di atas untuk mencegah pembagian tidak sah.'
                            : 'The invite link can strictly only be claimed by the recipient email above to prevent forwarded abuse.'}
                        </span>
                      </div>

                      <div className="flex items-center justify-end gap-2 pt-3 border-t border-[#F0F4FA]">
                        <button
                          type="button"
                          onClick={() => setIsInviteModalOpen(false)}
                          className="px-4 py-2 text-xs font-semibold text-[#5076AE] hover:text-[#223751]"
                        >
                          {language === 'id' ? 'Batal' : 'Cancel'}
                        </button>
                        <button
                          type="submit"
                          disabled={isInviting || !inviteEmail.trim()}
                          className="px-4 py-2 text-xs font-semibold text-white bg-[#3E6399] hover:bg-[#2F4D77] rounded-xl transition-colors disabled:opacity-50"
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
                      <div className="p-3 bg-emerald-50 border border-emerald-200 rounded-xl text-xs text-emerald-800">
                        {language === 'id'
                          ? 'Undangan berhasil dibuat! Bagikan tautan berikut kepada penerima:'
                          : 'Invitation created successfully! Share the link below with the recipient:'}
                      </div>

                      <div className="flex items-center gap-2 p-2 bg-[#F3F7FC] border border-[#DDE7F3] rounded-xl">
                        <input
                          type="text"
                          readOnly
                          value={generatedInviteLink}
                          className="bg-transparent text-xs text-[#223751] flex-1 outline-none font-mono"
                        />
                        <button
                          onClick={handleCopyInviteLink}
                          className="px-3 py-1.5 bg-[#3E6399] text-white rounded-lg text-xs font-semibold flex items-center gap-1 shrink-0 hover:bg-[#2F4D77] transition-colors"
                        >
                          {copiedLink ? <Check size={12} /> : <Copy size={12} />}
                          {copiedLink ? (language === 'id' ? 'Tersalin' : 'Copied') : language === 'id' ? 'Salin' : 'Copy'}
                        </button>
                      </div>

                      <button
                        onClick={() => {
                          setGeneratedInviteLink(null);
                          setIsInviteModalOpen(false);
                        }}
                        className="w-full py-2 bg-[#F0F4FA] hover:bg-[#E2EAF4] text-[#223751] rounded-xl text-xs font-semibold transition-colors"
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
              <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
                <div className="bg-white rounded-2xl shadow-xl border border-[#DDE7F3] max-w-lg w-full p-6 animate-in fade-in zoom-in-95 duration-150">
                  <div className="flex items-center justify-between pb-3 border-b border-[#F0F4FA]">
                    <h3 className="font-bold text-base text-[#223751]">
                      {language === 'id' ? 'Daftar Anggota Album' : 'Album Members'}
                    </h3>
                    <button
                      onClick={() => setIsMembersModalOpen(false)}
                      className="text-[#5076AE] hover:text-[#223751]"
                    >
                      <X size={18} />
                    </button>
                  </div>

                  <div className="mt-4 max-h-80 overflow-y-auto space-y-2">
                    {album.members.map((member) => {
                      const isOwner = member.role === 'OWNER';
                      const canRemove = album.currentUserRole === 'OWNER' && !isOwner;

                      return (
                        <div
                          key={member.id}
                          className="p-3 bg-[#F9FBFE] border border-[#E8EFF8] rounded-xl flex items-center justify-between gap-3 text-xs"
                        >
                          <div className="flex items-center gap-2.5">
                            <span className="w-7 h-7 rounded-full bg-[#3E6399] text-white flex items-center justify-center font-bold text-xs">
                              {member.user.name.charAt(0).toUpperCase()}
                            </span>
                            <div>
                              <p className="font-semibold text-[#223751]">{member.user.name}</p>
                              <p className="text-2xs text-[#5076AE]">{member.user.email}</p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2">
                            <span
                              className={`px-2 py-0.5 rounded-full text-2xs font-semibold ${
                                isOwner
                                  ? 'bg-amber-100 text-amber-800'
                                  : member.role === 'CONTRIBUTOR'
                                  ? 'bg-blue-100 text-blue-800'
                                  : 'bg-slate-100 text-slate-800'
                              }`}
                            >
                              {member.role}
                            </span>

                            {canRemove && (
                              <button
                                onClick={() => handleRemoveMember(member.userId)}
                                className="text-red-500 hover:text-red-700 p-1 rounded hover:bg-red-50 transition-colors"
                                title={language === 'id' ? 'Hapus Anggota' : 'Remove Member'}
                              >
                                <Trash2 size={13} />
                              </button>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>

                  {/* Pending Invitations (Owner Only) */}
                  {album.currentUserRole === 'OWNER' && pendingInvitations.length > 0 && (
                    <div className="mt-6 pt-4 border-t border-[#F0F4FA]">
                      <h4 className="font-bold text-xs text-[#223751] mb-2">
                        {language === 'id' ? 'Undangan Menunggu Konfirmasi' : 'Pending Invitations'}
                      </h4>
                      <div className="space-y-2 max-h-36 overflow-y-auto">
                        {pendingInvitations.map((inv) => (
                          <div
                            key={inv.id}
                            className="p-2.5 bg-amber-50/60 border border-amber-200/60 rounded-xl flex items-center justify-between text-2xs"
                          >
                            <div>
                              <p className="font-semibold text-amber-900">{inv.email}</p>
                              <p className="text-amber-700">
                                {inv.role} ·{' '}
                                {language === 'id' ? 'Kedaluwarsa' : 'Expires'}{' '}
                                {new Date(inv.expiresAt).toLocaleDateString()}
                              </p>
                            </div>
                            <button
                              onClick={() => handleRevokeInvite(inv.id)}
                              className="text-red-600 hover:text-red-800 font-semibold px-2 py-1 rounded bg-red-50"
                            >
                              {language === 'id' ? 'Cabut' : 'Revoke'}
                            </button>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}

                  <div className="mt-6 pt-3 border-t border-[#F0F4FA] flex justify-end">
                    <button
                      onClick={() => setIsMembersModalOpen(false)}
                      className="px-4 py-2 bg-[#3E6399] text-white text-xs font-semibold rounded-xl"
                    >
                      {language === 'id' ? 'Tutup' : 'Close'}
                    </button>
                  </div>
                </div>
              </div>
            )}
          </>
        )}
      </div>
    </main>
  );
}
