'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Plus,
  Users,
  Image as ImageIcon,
  ArrowRight,
  ShieldCheck,
  Lock,
  ChevronRight,
} from 'lucide-react';
import Navbar from '../../components/Navbar';
import StudioLoader from '../../components/StudioLoader';
import UserAuthModal from '../../components/UserAuthModal';
import SelfieModal from '../../components/SelfieModal';
import { useLanguage } from '../../components/LanguageProvider';
import {
  getUserSharedAlbums,
  createSharedAlbum,
  SharedAlbumItem,
  getAuthToken,
  getAuthUser,
  User,
} from '../../lib/api';

export default function SharedAlbumsPage() {
  const { t, language } = useLanguage();
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showSelfieModal, setShowSelfieModal] = useState(false);

  const [albums, setAlbums] = useState<SharedAlbumItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [isCreateOpen, setIsCreateOpen] = useState(false);
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);

  const token = typeof window !== 'undefined' ? getAuthToken() : null;

  useEffect(() => {
    setUser(getAuthUser());
    const onAuthChange = (e: any) => setUser(e.detail);
    window.addEventListener('auth-changed', onAuthChange);
    return () => window.removeEventListener('auth-changed', onAuthChange);
  }, []);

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
    <div className="min-h-screen bg-[#FAF7F0] text-[#2B2B2B] flex flex-col font-sans">
      <Navbar
        user={user}
        onOpenAuth={() => setShowAuthModal(true)}
        onOpenSelfie={() => setShowSelfieModal(true)}
      />

      {/* Clean Breadcrumb */}
      <div className="border-b border-[#2B2B2B]/8 bg-white/70">
        <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-2.5 flex items-center gap-2 text-xs text-[#5C6573] overflow-x-auto">
          <Link href="/" className="hover:text-[#425D9A] font-medium transition-colors">
            {t('Home')}
          </Link>
          <ChevronRight size={13} className="text-[#5C6573]/50" />
          <span className="text-[#1E2D4D] font-semibold truncate">
            {language === 'id' ? 'Album Bersama' : 'Shared Albums'}
          </span>
        </div>
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-8">
        {/* Header Hero */}
        <div className="bg-white rounded-3xl border border-[#2B2B2B]/10 shadow-[0_14px_34px_-20px_rgba(24,34,52,0.12)] overflow-hidden">
          <div className="pp-palette-bar" aria-hidden="true" />
          <div className="p-6 sm:p-9 flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="max-w-2xl space-y-2.5">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#425D9A]/10 text-[#425D9A] text-[11px] font-bold uppercase tracking-[0.08em]">
                <Lock size={12} />
                <span>{language === 'id' ? 'Akses Khusus Undangan' : 'Invite-Only Access'}</span>
              </div>
              <h1 className="font-display text-3xl sm:text-4xl font-extrabold tracking-tight text-[#1E2D4D]">
                {language === 'id' ? 'Album Bersama' : 'Shared Albums'}
              </h1>
              <p className="text-sm sm:text-[15px] text-[#5C6573] leading-relaxed">
                {language === 'id'
                  ? 'Kurasi dan bagikan foto terbaik bersama teman dan keluarga tanpa mengurangi batasan privasi acara asli.'
                  : 'Curate and share favorite event photos with friends and family with strict privacy isolation.'}
              </p>
            </div>

            {token && (
              <button
                onClick={() => setIsCreateOpen(true)}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#425D9A] hover:bg-[#354C82] text-white text-sm font-semibold shadow-xs transition-colors shrink-0 cursor-pointer"
              >
                <Plus size={16} />
                <span>{language === 'id' ? 'Buat Album Baru' : 'Create New Album'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Unauthenticated Prompt */}
        {!token && (
          <div className="text-center p-8 sm:p-11 bg-white rounded-3xl border border-[#2B2B2B]/10 shadow-[0_14px_34px_-20px_rgba(24,34,52,0.12)] max-w-lg mx-auto">
            <div className="w-14 h-14 rounded-2xl bg-[#425D9A]/10 text-[#425D9A] flex items-center justify-center mx-auto mb-5">
              <Lock size={26} />
            </div>
            <h2 className="font-display text-2xl font-extrabold text-[#1E2D4D]">
              {language === 'id' ? 'Masuk untuk Melihat Album' : 'Sign in to View Albums'}
            </h2>
            <p className="mt-2 text-sm text-[#5C6573] leading-relaxed max-w-sm mx-auto">
              {language === 'id'
                ? 'Album bersama bersifat privat khusus untuk anggota yang diundang secara langsung.'
                : 'Shared albums are private and invite-only.'}
            </p>
            <button
              onClick={() => setShowAuthModal(true)}
              className="mt-6 inline-flex items-center justify-center px-6 py-3 rounded-xl bg-[#425D9A] hover:bg-[#354C82] text-white text-sm font-semibold transition-colors cursor-pointer shadow-xs"
            >
              {language === 'id' ? 'Masuk Sekarang' : 'Sign In Now'}
            </button>
          </div>
        )}

        {/* Loading / Error */}
        {token && loading && (
          <StudioLoader
            variant="section"
            compact
            label={language === 'id' ? 'Memuat album bersama…' : 'Loading shared albums…'}
          />
        )}

        {token && !loading && error && (
          <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-sm font-medium">
            {error}
          </div>
        )}

        {/* Empty State */}
        {token && !loading && !error && albums.length === 0 && (
          <div className="text-center py-14 px-6 bg-white rounded-3xl border border-[#2B2B2B]/10 shadow-[0_14px_34px_-20px_rgba(24,34,52,0.12)] max-w-xl mx-auto">
            <div className="w-14 h-14 rounded-2xl bg-[#FFD100]/25 text-[#1E2D4D] flex items-center justify-center mx-auto mb-4">
              <ImageIcon size={28} />
            </div>
            <h2 className="font-display text-2xl font-extrabold text-[#1E2D4D]">
              {language === 'id' ? 'Belum Ada Album Bersama' : 'No Shared Albums Yet'}
            </h2>
            <p className="mt-2 text-sm text-[#5C6573] max-w-md mx-auto leading-relaxed">
              {language === 'id'
                ? 'Buat album bersama pertama Anda untuk mengumpulkan foto dari berbagai acara dan undang keluarga atau sahabat.'
                : 'Create your first shared album to curate photos from events and invite friends or family.'}
            </p>
            <button
              onClick={() => setIsCreateOpen(true)}
              className="mt-6 inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#D12730] hover:bg-[#B81F28] text-white text-sm font-semibold shadow-xs transition-colors cursor-pointer"
            >
              <Plus size={16} />
              <span>{language === 'id' ? 'Buat Album Pertama' : 'Create First Album'}</span>
            </button>
          </div>
        )}

        {/* Albums Grid */}
        {token && !loading && !error && albums.length > 0 && (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
            {albums.map((album) => {
              const roleLabel =
                album.userRole === 'OWNER'
                  ? language === 'id' ? 'Pemilik' : 'Owner'
                  : album.userRole === 'CONTRIBUTOR'
                  ? language === 'id' ? 'Kontributor' : 'Contributor'
                  : language === 'id' ? 'Penonton' : 'Viewer';

              return (
                <Link
                  key={album.id}
                  href={`/albums/${album.id}`}
                  className="group bg-white rounded-2xl border border-[#2B2B2B]/10 shadow-[0_10px_26px_-16px_rgba(24,34,52,0.12)] hover:shadow-[0_18px_36px_-18px_rgba(30,45,77,0.22)] hover:-translate-y-0.5 transition-all overflow-hidden flex flex-col"
                >
                  <div className="h-44 bg-gradient-to-br from-[#1E2D4D] via-[#344C82] to-[#5B2C6F] relative flex items-center justify-center overflow-hidden">
                    {album.coverUrl ? (
                      <img
                        src={album.coverUrl}
                        alt={album.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <ImageIcon size={42} className="text-[#FFD100]/75" />
                    )}
                    <span className="absolute top-3 right-3 text-[11px] font-semibold px-2.5 py-1 rounded-full bg-white/95 text-[#1E2D4D] shadow-xs">
                      {roleLabel}
                    </span>
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <h3 className="font-display font-bold text-lg text-[#1E2D4D] group-hover:text-[#425D9A] transition-colors line-clamp-1">
                        {album.title}
                      </h3>
                      {album.description && (
                        <p className="mt-1 text-xs text-[#5C6573] line-clamp-2 leading-relaxed">
                          {album.description}
                        </p>
                      )}
                    </div>

                    <div className="mt-5 pt-3.5 border-t border-[#2B2B2B]/8 flex items-center justify-between text-xs text-[#5C6573]">
                      <div className="flex items-center gap-3.5">
                        <span className="flex items-center gap-1.5 font-medium">
                          <ImageIcon size={13} className="text-[#425D9A]" />
                          {album.itemCount || 0} {language === 'id' ? 'foto' : 'photos'}
                        </span>
                        <span className="flex items-center gap-1.5 font-medium">
                          <Users size={13} className="text-[#D12730]" />
                          {album.memberCount || 1} {language === 'id' ? 'anggota' : 'members'}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[#425D9A] font-semibold group-hover:translate-x-0.5 transition-transform">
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
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-[#121C30]/65 backdrop-blur-xs">
            <div className="bg-white rounded-3xl shadow-2xl border border-[#2B2B2B]/10 max-w-lg w-full overflow-hidden">
              <div className="pp-palette-bar" aria-hidden="true" />
              <div className="p-6 sm:p-7">
                <h2 className="font-display text-xl font-extrabold text-[#1E2D4D]">
                  {language === 'id' ? 'Buat Album Bersama Baru' : 'Create New Shared Album'}
                </h2>
                <p className="mt-1 text-xs sm:text-sm text-[#5C6573] leading-relaxed">
                  {language === 'id'
                    ? 'Album ini bersifat privat dan hanya dapat dilihat oleh anggota yang Anda undang secara langsung.'
                    : 'This album is private and only accessible to members you explicitly invite.'}
                </p>

                {createError && (
                  <div className="mt-4 p-3 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs font-medium">
                    {createError}
                  </div>
                )}

                <form onSubmit={handleCreate} className="mt-5 space-y-4">
                  <div>
                    <label className="block text-xs font-semibold text-[#1E2D4D] mb-1.5">
                      {language === 'id' ? 'Judul Album *' : 'Album Title *'}
                    </label>
                    <input
                      type="text"
                      required
                      value={title}
                      onChange={(e) => setTitle(e.target.value)}
                      placeholder={language === 'id' ? 'Contoh: Momen Keluarga Bandung 2026' : 'e.g. Bandung Family Moments 2026'}
                      className="w-full h-11 px-3.5 text-sm rounded-xl border border-[#2B2B2B]/15 bg-white text-[#2B2B2B] placeholder-[#5C6573]/55 focus:border-[#425D9A] focus:ring-4 focus:ring-[#425D9A]/15 focus:outline-none transition-all"
                    />
                  </div>

                  <div>
                    <label className="block text-xs font-semibold text-[#1E2D4D] mb-1.5">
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
                      className="w-full px-3.5 py-2.5 text-sm rounded-xl border border-[#2B2B2B]/15 bg-white text-[#2B2B2B] placeholder-[#5C6573]/55 focus:border-[#425D9A] focus:ring-4 focus:ring-[#425D9A]/15 focus:outline-none transition-all"
                    />
                  </div>

                  <div className="p-3.5 rounded-xl bg-[#FAF7F0] border border-[#2B2B2B]/8 flex items-start gap-2.5 text-xs text-[#5C6573] leading-relaxed">
                    <ShieldCheck size={17} className="text-[#425D9A] shrink-0 mt-0.5" />
                    <span>
                      {language === 'id'
                        ? 'Izin Privasi Terjamin: Berbagi foto di album ini tidak akan memperluas izin foto privat kepada anggota yang belum memiliki akses ke acara sumbernya.'
                        : 'Privacy Preserved: Sharing photos in this album will never widen private event permissions to members without existing access.'}
                    </span>
                  </div>

                  <div className="mt-6 flex items-center justify-end gap-2.5 pt-4 border-t border-[#2B2B2B]/8">
                    <button
                      type="button"
                      onClick={() => setIsCreateOpen(false)}
                      disabled={isSubmitting}
                      className="px-4 py-2.5 text-xs sm:text-sm font-semibold text-[#5C6573] hover:text-[#1E2D4D] hover:bg-[#FAF7F0] rounded-xl transition-colors cursor-pointer"
                    >
                      {language === 'id' ? 'Batal' : 'Cancel'}
                    </button>
                    <button
                      type="submit"
                      disabled={isSubmitting || !title.trim()}
                      className="px-6 py-2.5 text-xs sm:text-sm font-semibold text-white bg-[#425D9A] hover:bg-[#354C82] rounded-xl shadow-xs transition-colors disabled:opacity-50 cursor-pointer"
                    >
                      {isSubmitting
                        ? language === 'id' ? 'Membuat…' : 'Creating…'
                        : language === 'id' ? 'Buat Album' : 'Create Album'}
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        )}
      </main>

      <UserAuthModal
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onSuccess={() => {
          setShowAuthModal(false);
          setUser(getAuthUser());
        }}
      />
      <SelfieModal
        isOpen={showSelfieModal}
        onClose={() => setShowSelfieModal(false)}
        user={user}
      />
    </div>
  );
}
