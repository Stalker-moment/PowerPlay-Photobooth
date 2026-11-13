'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Plus,
  Users,
  Image as ImageIcon,
  Calendar,
  ArrowRight,
  ShieldCheck,
  Lock,
  ChevronRight,
  ArrowLeft,
  Sparkles,
} from 'lucide-react';
import Navbar from '../../components/Navbar';
import UserAuthModal from '../../components/UserAuthModal';
import CamBoothModal from '../../components/CamBoothModal';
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

  // Create album modal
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
          <span className="text-[#233958] font-black truncate">
            {language === 'id' ? 'Album Bersama' : 'Shared Albums'}
          </span>
        </div>
      </div>

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12">
        {/* Header Hero Ticket */}
        <div className="bg-white rounded-3xl border-2 sm:border-3 border-[#233958] p-6 sm:p-8 shadow-[6px_6px_0_#233958] mb-8">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-6">
            <div className="max-w-2xl">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFCF36] border border-[#233958] text-[#233958] text-[11px] font-mono font-black uppercase tracking-wider mb-2 shadow-2xs">
                <Lock size={12} />
                <span>{language === 'id' ? 'Akses Khusus Undangan' : 'Invite-Only Access'}</span>
              </div>
              <h1 className="text-2xl sm:text-4xl font-black tracking-tight text-[#233958]">
                {language === 'id' ? 'Album Bersama' : 'Shared Albums'}
              </h1>
              <p className="mt-2 text-xs sm:text-sm text-[#233958]/80 font-bold leading-relaxed">
                {language === 'id'
                  ? 'Kurasi dan bagikan foto terbaik bersama teman dan keluarga tanpa mengurangi batasan privasi acara asli.'
                  : 'Curate and share favorite event photos with friends and family with strict privacy isolation.'}
              </p>
            </div>

            {token && (
              <button
                onClick={() => setIsCreateOpen(true)}
                className="inline-flex items-center justify-center gap-2 px-5 py-3 rounded-xl bg-[#233958] hover:bg-[#1a2b40] text-[#FFCF36] border-2 border-[#233958] font-mono text-xs font-black uppercase tracking-wider shadow-[3px_3px_0_#233958] transition-all shrink-0"
              >
                <Plus size={16} />
                <span>{language === 'id' ? 'Buat Album Baru' : 'Create New Album'}</span>
              </button>
            )}
          </div>
        </div>

        {/* Unauthenticated Prompt */}
        {!token && (
          <div className="mt-8 text-center p-8 sm:p-12 bg-white rounded-3xl border-2 sm:border-3 border-[#233958] shadow-[6px_6px_0_#233958] max-w-lg mx-auto">
            <div className="w-16 h-16 rounded-2xl bg-[#FFCF36] border-2 border-[#233958] text-[#233958] flex items-center justify-center mx-auto mb-4 shadow-[3px_3px_0_#233958]">
              <Lock size={30} />
            </div>
            <h2 className="text-xl font-black text-[#233958]">
              {language === 'id' ? 'Masuk untuk Melihat Album' : 'Sign in to View Albums'}
            </h2>
            <p className="mt-2 text-xs font-bold text-[#233958]/70 leading-relaxed max-w-sm mx-auto">
              {language === 'id'
                ? 'Album bersama bersifat privat khusus untuk anggota yang diundang secara langsung.'
                : 'Shared albums are private and invite-only.'}
            </p>
            <button
              onClick={() => setShowAuthModal(true)}
              className="mt-6 inline-flex items-center justify-center px-6 py-3 rounded-xl bg-[#233958] hover:bg-[#1a2b40] text-[#FFCF36] border-2 border-[#233958] font-mono text-xs font-black uppercase tracking-wider shadow-[3px_3px_0_#233958] transition-all"
            >
              {language === 'id' ? 'Masuk Sekarang' : 'Sign In Now'}
            </button>
          </div>
        )}

        {/* Loading / Error States */}
        {token && loading && (
          <div className="mt-12 text-center py-16">
            <div className="inline-block w-10 h-10 border-4 border-[#233958] border-t-[#FFCF36] rounded-full animate-spin" />
            <p className="mt-3 text-xs font-mono font-bold uppercase tracking-wider text-[#233958]">
              {language === 'id' ? 'Memuat album bersama...' : 'Loading shared albums...'}
            </p>
          </div>
        )}

        {token && !loading && error && (
          <div className="mt-6 p-4 rounded-xl bg-red-50 border-2 border-red-500 text-red-700 text-xs font-bold shadow-xs">
            {error}
          </div>
        )}

        {/* Empty State */}
        {token && !loading && !error && albums.length === 0 && (
          <div className="mt-8 text-center py-16 px-6 bg-white rounded-3xl border-2 sm:border-3 border-[#233958] shadow-[6px_6px_0_#233958] max-w-xl mx-auto">
            <div className="w-16 h-16 rounded-2xl bg-[#FFCF36] border-2 border-[#233958] text-[#233958] flex items-center justify-center mx-auto mb-4 shadow-[3px_3px_0_#233958]">
              <ImageIcon size={32} />
            </div>
            <h2 className="text-xl font-black text-[#233958]">
              {language === 'id' ? 'Belum Ada Album Bersama' : 'No Shared Albums Yet'}
            </h2>
            <p className="mt-2 text-xs font-bold text-[#233958]/70 max-w-md mx-auto leading-relaxed">
              {language === 'id'
                ? 'Buat album bersama pertama Anda untuk mengumpulkan foto dari berbagai acara dan undang keluarga atau sahabat.'
                : 'Create your first shared album to curate photos from events and invite friends or family.'}
            </p>
            <button
              onClick={() => setIsCreateOpen(true)}
              className="mt-6 inline-flex items-center gap-2 px-6 py-3 rounded-xl bg-[#FFCF36] hover:bg-[#ffd95e] text-[#233958] border-2 border-[#233958] font-mono text-xs font-black uppercase tracking-wider shadow-[3px_3px_0_#233958] transition-all"
            >
              <Plus size={16} />
              <span>{language === 'id' ? 'Buat Album Pertama' : 'Create First Album'}</span>
            </button>
          </div>
        )}

        {/* Albums Grid */}
        {token && !loading && !error && albums.length > 0 && (
          <div className="mt-6 grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-6">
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

              return (
                <Link
                  key={album.id}
                  href={`/albums/${album.id}`}
                  className="group block bg-white rounded-2xl border-2 border-[#233958] shadow-[4px_4px_0_#233958] hover:shadow-[6px_6px_0_#233958] hover:-translate-y-0.5 transition-all overflow-hidden flex flex-col"
                >
                  <div className="h-44 bg-[#FFF5DC] relative flex items-center justify-center overflow-hidden border-b-2 border-[#233958]">
                    {album.coverUrl ? (
                      <img
                        src={album.coverUrl}
                        alt={album.title}
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                    ) : (
                      <ImageIcon size={48} className="text-[#233958]/30" />
                    )}
                    <span className="absolute top-3 right-3 text-[10px] font-mono font-black px-2.5 py-0.5 rounded-full border border-[#233958] bg-[#FFCF36] text-[#233958] shadow-xs uppercase">
                      {roleLabel}
                    </span>
                  </div>

                  <div className="p-5 flex-1 flex flex-col justify-between">
                    <div>
                      <h3 className="font-black text-lg text-[#233958] group-hover:text-[#AD294F] transition-colors line-clamp-1">
                        {album.title}
                      </h3>
                      {album.description && (
                        <p className="mt-1 text-xs text-[#233958]/70 font-bold line-clamp-2">
                          {album.description}
                        </p>
                      )}
                    </div>

                    <div className="mt-5 pt-4 border-t-2 border-[#233958]/10 flex items-center justify-between text-xs font-mono font-bold text-[#233958]/70">
                      <div className="flex items-center gap-3">
                        <span className="flex items-center gap-1">
                          <ImageIcon size={13} className="text-[#233958]" />
                          {album.itemCount || 0} {language === 'id' ? 'foto' : 'photos'}
                        </span>
                        <span className="flex items-center gap-1">
                          <Users size={13} className="text-[#233958]" />
                          {album.memberCount || 1} {language === 'id' ? 'anggota' : 'members'}
                        </span>
                      </div>
                      <span className="inline-flex items-center gap-1 text-[#233958] font-black group-hover:translate-x-0.5 transition-transform">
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
          <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/60 backdrop-blur-xs">
            <div className="bg-white rounded-3xl shadow-[8px_8px_0_#233958] border-2 sm:border-3 border-[#233958] max-w-lg w-full p-6 sm:p-7 animate-in fade-in zoom-in-95 duration-150">
              <h2 className="text-xl font-black text-[#233958]">
                {language === 'id' ? 'Buat Album Bersama Baru' : 'Create New Shared Album'}
              </h2>
              <p className="mt-1 text-xs font-bold text-[#233958]/70 leading-relaxed">
                {language === 'id'
                  ? 'Album ini bersifat privat dan hanya dapat dilihat oleh anggota yang Anda undang secara langsung.'
                  : 'This album is private and only accessible to members you explicitly invite.'}
              </p>

              {createError && (
                <div className="mt-4 p-3 rounded-xl bg-red-50 border-2 border-red-500 text-red-700 text-xs font-bold">
                  {createError}
                </div>
              )}

              <form onSubmit={handleCreate} className="mt-5 space-y-4">
                <div>
                  <label className="block text-xs font-black text-[#233958] mb-1 uppercase tracking-wide">
                    {language === 'id' ? 'Judul Album *' : 'Album Title *'}
                  </label>
                  <input
                    type="text"
                    required
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    placeholder={language === 'id' ? 'Contoh: Momen Keluarga Bandung 2026' : 'e.g. Bandung Family Moments 2026'}
                    className="w-full px-3.5 py-2.5 text-xs font-bold rounded-xl border-2 border-[#233958] bg-white text-[#233958] placeholder-[#233958]/40 focus:outline-none focus:shadow-[2px_2px_0_#233958]"
                  />
                </div>

                <div>
                  <label className="block text-xs font-black text-[#233958] mb-1 uppercase tracking-wide">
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
                    className="w-full px-3.5 py-2 text-xs font-bold rounded-xl border-2 border-[#233958] bg-white text-[#233958] placeholder-[#233958]/40 focus:outline-none focus:shadow-[2px_2px_0_#233958]"
                  />
                </div>

                <div className="p-3.5 rounded-xl bg-[#FFF5DC] border-2 border-[#233958]/20 flex items-start gap-2.5 text-xs font-bold text-[#233958]/80 leading-relaxed">
                  <ShieldCheck size={18} className="text-[#233958] shrink-0 mt-0.5" />
                  <span>
                    {language === 'id'
                      ? 'Izin Privasi Terjamin: Berbagi foto di album ini tidak akan memperluas izin foto privat kepada anggota yang belum memiliki akses ke acara sumbernya.'
                      : 'Privacy Preserved: Sharing photos in this album will never widen private event permissions to members without existing access.'}
                  </span>
                </div>

                <div className="mt-6 flex items-center justify-end gap-3 pt-4 border-t-2 border-[#233958]/15">
                  <button
                    type="button"
                    onClick={() => setIsCreateOpen(false)}
                    disabled={isSubmitting}
                    className="px-4 py-2.5 text-xs font-mono font-black uppercase tracking-wider text-[#233958] hover:bg-[#FFF5DC] rounded-xl border-2 border-transparent hover:border-[#233958] transition-all"
                  >
                    {language === 'id' ? 'Batal' : 'Cancel'}
                  </button>
                  <button
                    type="submit"
                    disabled={isSubmitting || !title.trim()}
                    className="px-6 py-2.5 text-xs font-mono font-black uppercase tracking-wider text-[#FFCF36] bg-[#233958] hover:bg-[#1a2b40] rounded-xl border-2 border-[#233958] shadow-[3px_3px_0_#233958] transition-all disabled:opacity-50"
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
