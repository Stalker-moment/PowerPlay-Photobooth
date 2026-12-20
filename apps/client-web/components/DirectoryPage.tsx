'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Calendar,
  Camera,
  MapPin,
  Search,
  X,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  QrCode,
  Image as ImageIcon,
  Film,
  ScanFace,
} from 'lucide-react';
import Navbar from './Navbar';
import UserAuthModal from './UserAuthModal';
import SelfieModal from './SelfieModal';
import { GalleryCardSkeleton } from './StudioLoader';
import { useBoothSession } from './useBoothSession';
import { useLanguage } from './LanguageProvider';
import {
  API_BASE,
  CollectionItem,
  EventItem,
  getCollectionsPaged,
  getEventsPaged,
} from '../lib/api';

export default function DirectoryPage({ kind }: { kind: 'events' | 'collections' }) {
  const session = useBoothSession();
  const { language } = useLanguage();
  const isId = language === 'id';
  const [items, setItems] = useState<(EventItem | CollectionItem)[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [selfieModalOpen, setSelfieModalOpen] = useState(false);

  const [page, setPage] = useState(1);
  const [limit] = useState(12);
  const [totalCount, setTotalCount] = useState(0);
  const [totalPages, setTotalPages] = useState(1);

  const isEvents = kind === 'events';

  const load = useCallback(async (targetPage = page, searchTerm = search) => {
    setLoading(true);
    setError(false);
    try {
      if (isEvents) {
        const res = await getEventsPaged(targetPage, limit, searchTerm || undefined);
        setItems(res.items || []);
        setTotalCount(res.total || 0);
        setTotalPages(res.totalPages || 1);
        setPage(res.page || 1);
      } else {
        const res = await getCollectionsPaged(targetPage, limit, searchTerm || undefined);
        setItems(res.items || []);
        setTotalCount(res.total || 0);
        setTotalPages(res.totalPages || 1);
        setPage(res.page || 1);
      }
    } catch {
      setError(true);
    } finally {
      setLoading(false);
    }
  }, [isEvents, limit, page, search]);

  useEffect(() => {
    load(page, search);
  }, [page, load]);

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setPage(1);
    load(1, search);
  };

  const handleClearSearch = () => {
    setSearch('');
    setPage(1);
    load(1, '');
  };

  const handleOpenSelfieSearch = () => {
    if (!session.user) {
      session.openAuth();
    } else {
      setSelfieModalOpen(true);
    }
  };

  return (
    <div className="min-h-screen bg-[#FAF7F0] text-[#2B2B2B] flex flex-col font-sans selection:bg-[#FFD100]/35 selection:text-[#1E2D4D]">
      <Navbar
        user={session.user}
        onOpenAuth={session.openAuth}
        onOpenSelfie={handleOpenSelfieSearch}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-10 space-y-7">
        {/* Editorial Header */}
        <header className="relative bg-white rounded-3xl border border-[#2B2B2B]/10 overflow-hidden shadow-[0_14px_34px_-20px_rgba(24,34,52,0.12)]">
          <div className="pp-palette-bar" aria-hidden="true" />
          <div className="p-6 sm:p-9 relative">
            <img
              src="/event/bunga.png"
              alt=""
              aria-hidden="true"
              className="hidden sm:block absolute top-6 right-8 w-14 h-auto opacity-85 pointer-events-none select-none"
            />

            <div className="relative z-10 max-w-3xl space-y-3">
              <p className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-[#FAF7F0] border border-[#2B2B2B]/8 text-[11px] font-bold uppercase tracking-[0.12em] text-[#425D9A]">
                <span className="inline-flex items-center gap-1" aria-hidden="true">
                  <span className="w-1.5 h-1.5 rounded-full bg-[#D12730]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#FFD100]" />
                  <span className="w-1.5 h-1.5 rounded-full bg-[#3EC600]" />
                </span>
                <span>
                  {isEvents
                    ? (isId ? 'Galeri Dokumentasi Resmi · PowerPlay 3.0' : 'Official Event Gallery · PowerPlay 3.0')
                    : (isId ? 'Koleksi Acara · PowerPlay 3.0' : 'Event Collections · PowerPlay 3.0')}
                </span>
              </p>

              <h1 className="font-display text-3xl sm:text-4xl lg:text-[42px] font-extrabold text-[#1E2D4D] tracking-tight leading-[1.1]">
                {isEvents
                  ? isId
                    ? 'Setiap momen punya cerita yang layak disimpan.'
                    : 'Every moment has a story worth keeping.'
                  : isId
                  ? 'Kenangan yang saling terhubung.'
                  : 'Stories that belong together.'}
              </h1>

              <p className="text-sm sm:text-[15px] text-[#5C6573] leading-relaxed max-w-2xl">
                {isEvents
                  ? isId
                    ? 'Telusuri dokumentasi foto & video resmi dari tim media acara, atau gunakan swafoto singkat untuk menemukan kemunculan wajah Anda.'
                    : 'Explore official media uploaded by event photographers, or take a quick selfie to find photos you appear in.'
                  : isId
                  ? 'Kumpulan acara tematik yang dikurasi dalam satu rangkaian dokumentasi.'
                  : 'Curated event collections organized into connected galleries.'}
              </p>

              <div className="pt-2 flex flex-wrap items-center gap-2.5">
                <button
                  type="button"
                  onClick={handleOpenSelfieSearch}
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl bg-[#425D9A] hover:bg-[#354C82] text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer shadow-xs"
                >
                  <ScanFace className="w-4 h-4 text-[#FFD100]" />
                  <span>{isId ? 'Cari Foto Lewat Swafoto' : 'Find Photos by Selfie'}</span>
                </button>
                <Link
                  href="/c"
                  className="inline-flex items-center gap-2 px-4 py-2.5 rounded-xl border border-[#2B2B2B]/14 bg-white hover:bg-[#FAF7F0] text-[#2B2B2B] text-xs sm:text-sm font-semibold transition-colors"
                >
                  <QrCode className="w-4 h-4 text-[#D12730]" />
                  <span>{isId ? 'Klaim Struk Photobooth' : 'Claim Booth Strip'}</span>
                </Link>
                <span className="hidden sm:inline-flex items-center gap-1.5 px-3 py-2 text-xs font-medium text-[#5C6573]">
                  <Film className="w-3.5 h-3.5 text-[#425D9A]" />
                  <span>{isId ? 'Foto & Video Tim Media' : 'Official Media Coverage'}</span>
                </span>
              </div>
            </div>
          </div>
        </header>

        {/* Search & Directory Controls Bar */}
        <section className="bg-white rounded-2xl border border-[#2B2B2B]/10 p-4 shadow-[0_6px_18px_-14px_rgba(24,34,52,0.10)] flex flex-col md:flex-row items-center justify-between gap-3.5">
          <form onSubmit={handleSearchSubmit} className="relative w-full md:max-w-xl">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#5C6573]/70 pointer-events-none" />
            <input
              type="search"
              placeholder={
                isEvents
                  ? isId
                    ? 'Cari nama acara, lokasi, atau tema...'
                    : 'Search by event name, venue, or theme...'
                  : isId
                  ? 'Cari koleksi momen...'
                  : 'Search collections...'
              }
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full h-11 pl-10 pr-24 rounded-xl border border-[#2B2B2B]/14 bg-[#FAF7F0]/70 focus:bg-white text-sm text-[#2B2B2B] placeholder-[#5C6573]/60 focus:border-[#425D9A] focus:ring-4 focus:ring-[#425D9A]/15 focus:outline-none transition-all"
            />
            {search && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="cam-icon-button absolute right-14 top-1/2 -translate-y-1/2 text-[#5C6573] hover:text-[#2B2B2B]"
                aria-label={isId ? 'Hapus pencarian' : 'Clear search'}
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="submit"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 h-8 px-3.5 rounded-lg bg-[#425D9A] hover:bg-[#354C82] text-white text-xs font-semibold transition-colors cursor-pointer"
            >
              {isId ? 'Cari' : 'Find'}
            </button>
          </form>

          <div className="w-full md:w-auto flex items-center justify-between md:justify-end gap-3 text-xs">
            <span className="px-3 py-1.5 rounded-lg bg-[#FAF7F0] border border-[#2B2B2B]/8 text-[#5C6573] font-mono font-semibold">
              {loading
                ? (isId ? 'Memuat…' : 'Loading…')
                : `${totalCount} ${isId ? (isEvents ? 'Acara' : 'Koleksi') : (isEvents ? 'Events' : 'Collections')}`}
            </span>
            <Link
              href={isEvents ? '/collections' : '/events'}
              className="inline-flex items-center gap-1 px-3.5 py-2 rounded-lg border border-[#2B2B2B]/12 bg-white hover:bg-[#FAF7F0] text-[#2B2B2B] font-semibold transition-colors"
            >
              <span>{isEvents ? (isId ? 'Koleksi' : 'Collections') : (isId ? 'Semua Acara' : 'All Events')}</span>
              <ArrowUpRight className="w-3.5 h-3.5 text-[#425D9A]" />
            </Link>
          </div>
        </section>

        {/* Content Area */}
        {loading ? (
          <GalleryCardSkeleton count={6} />
        ) : error ? (
          <div className="bg-white rounded-2xl border border-[#2B2B2B]/10 p-8 sm:p-12 text-center shadow-[0_14px_34px_-18px_rgba(24,34,52,0.12)] max-w-lg mx-auto">
            <div className="w-12 h-12 rounded-2xl bg-red-50 text-[#D12730] flex items-center justify-center mx-auto mb-4">
              <RefreshCw className="w-5 h-5" />
            </div>
            <h2 className="font-display text-xl font-bold text-[#1E2D4D]">
              {isId ? 'Halaman belum berhasil dimuat' : 'Could not load event gallery'}
            </h2>
            <p className="text-sm text-[#5C6573] mt-2 leading-relaxed">
              {isId
                ? 'Terjadi kendala saat menghubungkan ke galeri foto. Silakan muat ulang untuk mencoba kembali.'
                : 'Unable to reach the gallery server. Please check your connection and try again.'}
            </p>
            <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-2.5">
              <button
                type="button"
                onClick={() => load(page, search)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#425D9A] hover:bg-[#354C82] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{isId ? 'Muat Ulang' : 'Try Again'}</span>
              </button>
              <Link
                href="/"
                className="w-full sm:w-auto inline-flex items-center justify-center px-5 py-2.5 rounded-xl border border-[#2B2B2B]/14 bg-white hover:bg-[#FAF7F0] text-[#2B2B2B] text-xs font-semibold transition-colors"
              >
                {isId ? 'Ke Beranda' : 'Go Home'}
              </Link>
            </div>
          </div>
        ) : items.length === 0 ? (
          <div className="bg-white rounded-2xl border border-[#2B2B2B]/10 p-8 sm:p-12 text-center shadow-[0_14px_34px_-18px_rgba(24,34,52,0.12)] max-w-lg mx-auto">
            <div className="w-12 h-12 rounded-2xl bg-[#FAF7F0] text-[#425D9A] flex items-center justify-center mx-auto mb-4">
              <Camera className="w-5 h-5" />
            </div>
            <h2 className="font-display text-xl font-bold text-[#1E2D4D]">
              {search
                ? isId
                  ? 'Tidak ada acara yang cocok.'
                  : 'No matching events found.'
                : isId
                ? 'Belum ada acara publik tersedia.'
                : 'No public events available yet.'}
            </h2>
            <p className="text-sm text-[#5C6573] mt-2 leading-relaxed">
              {search
                ? isId
                  ? 'Coba gunakan kata kunci nama acara atau lokasi yang berbeda.'
                  : 'Try searching with different keywords or location.'
                : isId
                ? 'Dokumentasi acara resmi akan tampil di sini segera setelah penyelenggara membagikannya.'
                : 'Official event galleries will appear here as soon as organizers publish them.'}
            </p>
            {search && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="mt-6 inline-flex items-center justify-center px-5 py-2.5 rounded-xl bg-[#425D9A] hover:bg-[#354C82] text-white text-xs font-semibold transition-colors cursor-pointer"
              >
                {isId ? 'Hapus Filter Pencarian' : 'Clear Search'}
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-8">
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
              {items.map((item) => {
                const event = item as EventItem;
                const collection = item as CollectionItem;
                const cover = item.coverUrl
                  ? (item.coverUrl.startsWith('http') ? item.coverUrl : `${API_BASE}${item.coverUrl}`)
                  : null;

                return (
                  <article
                    key={item.id}
                    className="group bg-white rounded-2xl border border-[#2B2B2B]/8 shadow-[0_10px_26px_-16px_rgba(24,34,52,0.12)] hover:shadow-[0_18px_38px_-18px_rgba(30,45,77,0.22)] hover:-translate-y-0.5 transition-all flex flex-col justify-between overflow-hidden"
                  >
                    <Link href={`/${kind}/${item.slug}`} className="block relative aspect-[16/10] w-full bg-gradient-to-br from-[#1E2D4D] via-[#344C82] to-[#5B2C6F] overflow-hidden">
                      {cover ? (
                        <img
                          src={cover}
                          alt={item.title}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center text-white">
                          <Camera className="w-9 h-9 text-[#FFD100] mb-2 opacity-90" />
                          <span className="text-[10px] font-mono tracking-[0.16em] text-white/75 uppercase">
                            POWERPLAY GALLERY
                          </span>
                        </div>
                      )}

                      <div className="absolute bottom-3 left-3 px-2.5 py-1 rounded-lg bg-[#1E2D4D]/80 backdrop-blur-xs text-white text-[11px] font-mono font-semibold flex items-center gap-1.5 border border-white/15">
                        <ImageIcon className="w-3.5 h-3.5 text-[#FFD100]" />
                        <span>
                          {isEvents ? (event.mediaCount ?? 0) : (collection.eventsCount ?? 0)}{' '}
                          {isId
                            ? (isEvents ? 'Media' : 'Acara')
                            : (isEvents ? 'Media' : 'Events')}
                        </span>
                      </div>
                    </Link>

                    <div className="p-5 flex-1 flex flex-col justify-between space-y-4">
                      <div className="space-y-1.5">
                        <p className="text-[11px] font-semibold uppercase tracking-[0.08em] text-[#425D9A]">
                          {isEvents ? (event.collection?.title || (isId ? 'Galeri Acara' : 'Event Gallery')) : (isId ? 'Koleksi Terkurasi' : 'Curated Collection')}
                        </p>

                        <h2 className="font-display text-lg font-bold text-[#1E2D4D] tracking-tight group-hover:text-[#D12730] transition-colors leading-snug">
                          <Link href={`/${kind}/${item.slug}`}>
                            {item.title}
                          </Link>
                        </h2>

                        {item.description && (
                          <p className="text-xs sm:text-[13px] text-[#5C6573] line-clamp-2 leading-relaxed">
                            {item.description}
                          </p>
                        )}
                      </div>

                      {isEvents && (event.date || event.location) && (
                        <div className="pt-3 border-t border-[#2B2B2B]/8 flex flex-wrap items-center gap-3.5 text-xs text-[#5C6573]">
                          {event.date && (
                            <span className="flex items-center gap-1.5 font-mono text-[11px]">
                              <Calendar className="w-3.5 h-3.5 text-[#425D9A]" />
                              <span>
                                {(() => {
                                  try {
                                    const d = new Date(event.date);
                                    return !isNaN(d.getTime())
                                      ? d.toLocaleDateString(isId ? 'id-ID' : 'en-GB', {
                                          day: 'numeric',
                                          month: 'short',
                                          year: 'numeric',
                                        })
                                      : '';
                                  } catch {
                                    return '';
                                  }
                                })()}
                              </span>
                            </span>
                          )}
                          {event.location && (
                            <span className="flex items-center gap-1.5 text-[11px] truncate max-w-[165px]">
                              <MapPin className="w-3.5 h-3.5 text-[#D12730] shrink-0" />
                              <span className="truncate">{event.location}</span>
                            </span>
                          )}
                        </div>
                      )}

                      <div className="pt-1 flex items-center gap-2">
                        <Link
                          href={`/${kind}/${item.slug}`}
                          className="flex-1 inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl bg-[#425D9A] hover:bg-[#354C82] text-white text-xs font-semibold transition-colors"
                        >
                          <span>{isId ? 'Buka Galeri Foto' : 'Open Gallery'}</span>
                          <ArrowRight className="w-3.5 h-3.5" />
                        </Link>
                        {isEvents && (
                          <Link
                            href={`/events/${item.slug}`}
                            className="h-10 w-10 rounded-xl border border-[#2B2B2B]/12 bg-[#FAF7F0] hover:bg-[#FFD100]/30 text-[#1E2D4D] inline-flex items-center justify-center transition-colors"
                            title={isId ? 'Cari foto saya di acara ini' : 'Find my photos in this event'}
                            aria-label={isId ? 'Cari foto saya di acara ini' : 'Find my photos in this event'}
                          >
                            <ScanFace className="w-4 h-4" />
                          </Link>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {totalPages > 1 && (
              <div className="bg-white rounded-2xl border border-[#2B2B2B]/8 p-4 flex flex-col sm:flex-row items-center justify-between gap-4">
                <span className="text-xs font-mono text-[#5C6573]">
                  {isId
                    ? `Halaman ${page} dari ${totalPages} (${totalCount} item)`
                    : `Page ${page} of ${totalPages} (${totalCount} items)`}
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page <= 1}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#2B2B2B]/12 bg-white hover:bg-[#FAF7F0] text-[#2B2B2B] text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>{isId ? 'Sebelumnya' : 'Prev'}</span>
                  </button>

                  <div className="flex items-center gap-1">
                    {Array.from({ length: totalPages }, (_, idx) => idx + 1)
                      .filter((pNum) => pNum === 1 || pNum === totalPages || Math.abs(pNum - page) <= 1)
                      .map((pNum) => (
                        <button
                          key={pNum}
                          type="button"
                          onClick={() => setPage(pNum)}
                          className={`w-8 h-8 rounded-lg border text-xs font-mono font-semibold transition-colors cursor-pointer ${
                            pNum === page
                              ? 'bg-[#425D9A] text-white border-[#425D9A]'
                              : 'bg-white text-[#2B2B2B] border-[#2B2B2B]/12 hover:bg-[#FAF7F0]'
                          }`}
                        >
                          {pNum}
                        </button>
                      ))}
                  </div>

                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={page >= totalPages}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg border border-[#2B2B2B]/12 bg-white hover:bg-[#FAF7F0] text-[#2B2B2B] text-xs font-semibold disabled:opacity-40 disabled:cursor-not-allowed transition-colors cursor-pointer"
                  >
                    <span>{isId ? 'Selanjutnya' : 'Next'}</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      <UserAuthModal
        isOpen={session.authOpen}
        onClose={session.closeAuth}
        currentUser={session.user}
        onUserSelected={session.selectUser}
      />

      {session.user && selfieModalOpen && (
        <SelfieModal
          isOpen={selfieModalOpen}
          onClose={() => setSelfieModalOpen(false)}
          user={session.user}
          onSuccess={() => {
            session.onLinked();
            setSelfieModalOpen(false);
          }}
        />
      )}
    </div>
  );
}
