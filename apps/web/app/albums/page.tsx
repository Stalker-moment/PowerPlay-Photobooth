'use client';

import { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Plus, Users, Image as ImageIcon, Calendar, ArrowRight, ShieldCheck, Lock } from 'lucide-react';
import { useLanguage } from '../../components/LanguageProvider';
import { getUserSharedAlbums, createSharedAlbum, SharedAlbumItem, getAuthToken } from '../../lib/api';

export default function SharedAlbumsPage() {
  const { t, language } = useLanguage();
  const router = useRouter();

  const [albums, setAlbums] = useState<SharedAlbumItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  // Create album modal
  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const token = typeof window !== 'undefined' ? getAuthToken() : null;

  useEffect(() => {
    if (!token) {
      setLoading(false);
      return;
    }
    loadAlbums();
  }, [token]);

  async function loadAlbums() {
    setLoading(true);
    setError(null);
    try {
      const data = await getUserSharedAlbums();
      setAlbums(data);
    } catch (err: any) {
      setError(err.message || 'Failed to load albums');
    } finally {
      setLoading(false);
    }
  }

  async function handleCreate(e: React.FormEvent) {
    e.preventDefault();
    if (!title.trim()) return;
    setIsSubmitting(true);
    setCreateError(null);
    try {
      const newAlbum = await createSharedAlbum({
        title: title.trim(),
        description: description.trim() || undefined,
      });
      setIsCreateOpen(false);
      setTitle('');
      setDescription('');
      router.push(`/albums/${newAlbum.id}`);
    } catch (err: any) {
      setCreateError(err.message || 'Failed to create album');
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <main className="min-h-screen bg-[#F3F7FC] text-[#223751] px-4 sm:px-6 lg:px-8 py-10">
      <div className="max-w-6xl mx-auto">
        {/* Header */}
        <div className="flex flex-col sm:flex-row sm:items-center justify-between pb-6 border-b border-[#DDE7F3] gap-4">
          <div>
            <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#E3EDF8] text-[#3E6399] text-xs font-semibold uppercase tracking-wider mb-2">
              <Lock size={12} />
              {language === 'id' ? 'Akses Khusus Undangan' : 'Invite-Only Access'}
            </div>
            <h1 className="text-3xl font-extrabold tracking-tight text-[#223751]">
              {language === 'id' ? 'Album Bersama' : 'Shared Albums'}
            </h1>
            <p className="mt-1 text-sm text-[#5076AE]">
              {language === 'id'
                ? 'Kurasi dan bagikan foto terbaik bersama teman dan keluarga tanpa mengurangi izin privasi acara asli.'
                : 'Curate and share favorite event photos with friends and family with strict privacy isolation.'}
            </p>
          </div>

          {token && (
            <button
              onClick={() => setIsCreateOpen(true)}
              className="inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl bg-[#3E6399] hover:bg-[#2F4D77] text-white text-sm font-semibold shadow-sm transition-all focus:outline-none focus:ring-2 focus:ring-[#5076AE] focus:ring-offset-2"
            >
              <Plus size={16} />
              {language === 'id' ? 'Buat Album Baru' : 'Create New Album'}
            </button>
          )}
        </div>

        {/* Unauthenticated Prompt */}
        {!token && (
          <div className="mt-12 text-center p-12 bg-white rounded-2xl border border-[#DDE7F3] shadow-sm max-w-md mx-auto">
            <Lock size={40} className="mx-auto text-[#5076AE] mb-3" />
            <h2 className="text-lg font-bold text-[#223751]">
              {language === 'id' ? 'Masuk untuk Melihat Album' : 'Sign in to View Albums'}
            </h2>
            <p className="mt-2 text-sm text-[#5076AE]">
              {language === 'id'
                ? 'Album bersama bersifat privat khusus untuk anggota yang diundang.'
                : 'Shared albums are private and invite-only.'}
            </p>
            <Link
              href="/login"
              className="mt-6 inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#3E6399] text-white text-sm font-semibold hover:bg-[#2F4D77] transition-all"
            >
              {language === 'id' ? 'Masuk Sekarang' : 'Sign In Now'}
            </Link>
          </div>
        )}

        {/* Loading / Error States */}
        {token && loading && (
          <div className="mt-12 text-center py-16">
            <div className="inline-block w-8 h-8 border-3 border-[#3E6399] border-t-transparent rounded-full animate-spin" />
            <p className="mt-3 text-sm text-[#5076AE]">
              {language === 'id' ? 'Memuat album bersama...' : 'Loading shared albums...'}
            </p>
          </div>
        )}

        {token && !loading && error && (
          <div className="mt-8 p-4 rounded-xl bg-red-50 border border-red-200 text-red-700 text-sm">
            {error}
          </div>
        )}

        {/* Empty State */}
        {token && !loading && !error && albums.length === 0 && (
          <div className="mt-12 text-center py-16 bg-white rounded-2xl border border-[#DDE7F3] shadow-sm">
            <ImageIcon size={44} className="mx-auto text-[#5076AE]/60 mb-3" />
            <h2 className="text-lg font-bold text-[#223751]">
              {language === 'id' ? 'Belum Ada Album Bersama' : 'No Shared Albums Yet'}
            </h2>
            <p className="mt-1 text-sm text-[#5076AE] max-w-md mx-auto">
              {language === 'id'
                ? 'Buat album bersama pertama Anda untuk mengumpulkan foto dari berbagai acara dan undang keluarga atau teman.'
                : 'Create your first shared album to curate photos from events and invite friends or family.'}
            </p>
            <button
              onClick={() => setIsCreateOpen(true)}
              className="mt-6 inline-flex items-center gap-2 px-5 py-2.5 rounded-xl bg-[#3E6399] text-white text-sm font-semibold hover:bg-[#2F4D77] transition-all"
            >
              <Plus size={16} />
              {language === 'id' ? 'Buat Album Pertama' : 'Create First Album'}
            </button>
          </div>
        )}

        {/* Albums Grid */}
        {token && !loading && !error && albums.length > 0 && (
          <div className="mt-8 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {albums.map((album) => {
              const roleLabel =
                album.userRole === 'OWNER'
                  ? language === 'id'
                    ? 'Pemilik'
                    : 'Owner'
                  : album.userRole === 'CONTRIBUTOR'
                  ? language === 'id'
                    ? 'Kontributor'
                    : 'Contributor'
                  : language === 'id'
                  ? 'Penonton'
                  : 'Viewer';

              const roleBadgeColor =
                album.userRole === 'OWNER'
                  ? 'bg-amber-100 text-amber-800 border-amber-200'
                  : album.userRole === 'CONTRIBUTOR'
                  ? 'bg-blue-100 text-blue-800 border-blue-200'
                  : 'bg-slate-100 text-slate-800 border-slate-200';

              return (
                <Link
                  key={album.id}
                  href={`/albums/${album.id}`}
                  className="group block bg-white rounded-2xl border border-[#DDE7F3] shadow-sm hover:shadow-md transition-all overflow-hidden flex flex-col"
                >
                  <div className="h-44 bg-[#EAF0F8] relative flex items-center justify-center overflow-hidden">
                    {album.coverUrl ? (
                      <img
                        src={album.coverUrl}
                        alt={album.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <ImageIcon size={48} className="text-[#A2B8D4]" />
                    )}
                    <span
                      className={`absolute top-3 right-3 text-xs font-semibold px-2.5 py-0.5 rounded-full border shadow-xs ${roleBadgeColor}`}
                    >
                      {roleLabel}
                    </span>
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <h3 className="font-bold text-lg text-[#223751] group-hover:text-[#3E6399] transition-colors line-clamp-1">
                        {album.title}
                      </h3>
                      {album.description && (
                        <p className="mt-1 text-xs text-[#5076AE] line-clamp-2">{album.description}</p>
                      )}
                    </div>

                    <div className="mt-5 pt-4 border-t border-[#F0F4FA] flex items-center justify-between text-xs text-[#5076AE]">
                      <div className="flex items-center gap-3">
                        <span className="flex items-center gap-1 font-medium">
                          <ImageIcon size={13} />
                          {album.itemCount || 0} {language === 'id' ? 'foto' : 'photos'}
                        </span>
                        <span className="flex items-center gap-1 font-medium">
                          <Users size={13} />
                          {album.memberCount || 1} {language === 'id' ? 'anggota' : 'members'}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[#3E6399] font-semibold group-hover:translate-x-0.5 transition-transform">
                        {language === 'id' ? 'Buka' : 'View'}
                        <ArrowRight size={13} />
                      </span>
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        )}

        {/* Create Album Modal */}
        {isCreateOpen && (
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/40 backdrop-blur-xs">
            <div className="bg-white rounded-2xl shadow-xl border border-[#DDE7F3] max-w-lg w-full p-6 animate-in fade-in zoom-in-95 duration-150">
              <h2 className="text-xl font-bold text-[#223751]">
                {language === 'id' ? 'Buat Album Bersama Baru' : 'Create New Shared Album'}
              </h2>
              <p className="mt-1 text-xs text-[#5076AE]">
                {language === 'id'
                  ? 'Album ini bersifat privat dan hanya dapat dilihat oleh anggota yang Anda undang secara langsung.'
                  : 'This album is private and only accessible to members you explicitly invite.'}
              </p>

              {createError && (
                <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs">
                  {createError}
                </div>
              )}

              <form onSubmit={handleCreate} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-semibold text-[#223751] mb-1">
                    {language === 'id' ? 'Judul Album *' : 'Album Title *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={language === 'id' ? 'Contoh: Momen Keluarga Bandung 2026' : 'e.g. Bandung Family Moments 2026'}
                    className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#DDE7F3] bg-[#F9FBFE] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#3E6399]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-semibold text-[#223751] mb-1">
                    {language === 'id' ? 'Deskripsi (Opsional)' : 'Description (Optional)'}
                  </label>
                  <textarea
                    rows={3}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={
                      language === 'id'
                        ? 'Catatan singkat tentang koleksi foto ini...'
                        : 'Short note about this curated collection...'
                    }
                    className="w-full px-3.5 py-2 text-sm rounded-xl border border-[#DDE7F3] bg-[#F9FBFE] focus:bg-white focus:outline-none focus:ring-2 focus:ring-[#3E6399]"
                  />
                </div>

                <div className="p-3 rounded-xl bg-[#F3F7FC] border border-[#DDE7F3] flex items-start gap-2.5 text-xs text-[#5076AE]">
                  <ShieldCheck size={16} className="text-[#3E6399] shrink-0 mt-0.5" />
                  <span>
                    {language === 'id'
                      ? 'Izin Privasi Terjamin: Berbagi foto di album ini tidak akan memperluas izin foto privat kepada anggota yang belum memiliki akses ke acara sumbernya.'
                      : 'Privacy Preserved: Sharing photos in this album will never widen private event permissions to members without existing access.'}
                  </span>
                </div>

                <div className="mt-6 flex items-center justify-end gap-3 pt-3 border-t border-[#F0F4FA]">
                  <button
                    type="button"
                    onClick={() => setIsCreateOpen(false)}
                    disabled={isSubmitting}
                    className="px-4 py-2 text-sm font-semibold text-[#5076AE] hover:text-[#223751] rounded-xl hover:bg-[#F3F7FC] transition-colors"
                  >
                    {language === 'id' ? 'Batal' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || !title.trim()}
                    className="px-5 py-2 text-sm font-semibold text-white bg-[#3E6399] hover:bg-[#2F4D77] rounded-xl shadow-xs transition-colors disabled:opacity-50"
                  >
                    {isSubmitting
                      ? language === 'id'
                        ? 'Membuat...'
                        : 'Creating...'
                      : language === 'id'
                      ? 'Buat Album'
                      : 'Create Album'}
                  </button>
                </div>
              </form>
            </div>
          </div>
        )}
      </div>
    </main>
  );
}
