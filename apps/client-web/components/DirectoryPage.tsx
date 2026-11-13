'use client';

import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import {
  ArrowRight,
  ArrowUpRight,
  Calendar,
  Camera,
  Layers,
  MapPin,
  Search,
  X,
  RefreshCw,
  ChevronLeft,
  ChevronRight,
  Sparkles,
  QrCode,
  Image as ImageIcon,
  CheckCircle2,
  Film,
} from 'lucide-react';
import Navbar from './Navbar';
import UserAuthModal from './UserAuthModal';
import SelfieModal from './SelfieModal';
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
  const { t, language } = useLanguage();
  const [items, setItems] = useState<(EventItem | CollectionItem)[]>([]);
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(false);
  const [selfieModalOpen, setSelfieModalOpen] = useState(false);

  // Pagination state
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
    <div className="min-h-screen bg-[#FFF5DC] text-[#233958] flex flex-col font-sans selection:bg-[#FFCF36] selection:text-[#233958]">
      <Navbar
        user={session.user}
        onOpenAuth={session.openAuth}
        onOpenSelfie={handleOpenSelfieSearch}
      />

      <main className="flex-1 max-w-7xl w-full mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 space-y-8">
        {/* Hero Section */}
        <header className="relative bg-white rounded-3xl border-2 sm:border-3 border-[#233958] p-6 sm:p-10 shadow-[7px_7px_0_#233958] overflow-hidden">
          {/* Subtle Decorative Pattern */}
          <div className="absolute -top-12 -right-12 w-48 h-48 bg-[#FFCF36]/20 rounded-full blur-2xl pointer-events-none" />
          
          <div className="relative z-10 max-w-3xl space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-[#FFCF36] border-2 border-[#233958] text-[#233958] text-[10px] sm:text-xs font-mono font-black uppercase tracking-wider shadow-[2px_2px_0_#233958]">
                <Camera className="w-3.5 h-3.5" />
                <span>{isEvents ? (language === 'id' ? 'GALERI DOKUMENTASI RESMI' : 'OFFICIAL EVENT GALLERY') : (language === 'id' ? 'KOLEKSI ACARA' : 'EVENT COLLECTIONS')}</span>
              </span>
              <span className="inline-flex items-center gap-1 px-2.5 py-1 rounded-full bg-[#233958] text-[#FFCF36] text-[10px] sm:text-xs font-mono font-black uppercase">
                <span>POWERPLAY 3.0</span>
              </span>
            </div>

            <h1 className="text-2xl sm:text-4xl lg:text-5xl font-black text-[#233958] tracking-tight leading-[1.15]">
              {isEvents
                ? language === 'id'
                  ? 'Setiap Momen, Punya Cerita Yang Layak Dikenang.'
                  : 'Every Moment Has a Story Worth Keeping.'
                : language === 'id'
                ? 'Kenangan Yang Saling Terhubung.'
                : 'Stories That Belong Together.'}
            </h1>

            <p className="text-xs sm:text-sm md:text-base font-bold text-[#233958]/80 leading-relaxed max-w-2xl">
              {isEvents
                ? language === 'id'
                  ? 'Telusuri dokumentasi foto & video resmi dari tim media acara, atau gunakan pencarian wajah dengan swafoto untuk menemukan momen kamu secara instan.'
                  : 'Explore high-resolution media uploaded by event photographers, or use intelligent face matching with a quick selfie to discover all your shots.'
                : language === 'id'
                ? 'Kumpulan acara tematik yang dikurasi dalam satu rangkaian cerita momen spesial.'
                : 'A curated collection of events organized into thoughtful, connected memories.'}
            </p>

            {/* Capability Feature Badges */}
            <div className="pt-2 flex flex-wrap items-center gap-2 sm:gap-3 text-xs font-mono font-black">
              <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFF5DC] border border-[#233958]/30 text-[#233958]">
                <Film className="w-3.5 h-3.5 text-[#233958]" />
                <span>{language === 'id' ? 'Foto & Video Tim Media' : 'Media Team Coverage'}</span>
              </span>
              <button
                type="button"
                onClick={handleOpenSelfieSearch}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#233958] hover:bg-[#1a2b40] text-[#FFCF36] transition-all cursor-pointer shadow-[2px_2px_0_#233958]"
              >
                <Sparkles className="w-3.5 h-3.5 text-[#FFCF36]" />
                <span>{language === 'id' ? 'Pencarian Wajah Cerdas' : 'AI Face Search'}</span>
              </button>
              <Link
                href="/c"
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-xl bg-[#FFCF36] hover:bg-[#ffe066] text-[#233958] border border-[#233958] transition-all shadow-[2px_2px_0_#233958]"
              >
                <QrCode className="w-3.5 h-3.5 text-[#233958]" />
                <span>{language === 'id' ? 'Klaim Struk Photobooth' : 'Claim Booth Strip'}</span>
              </Link>
            </div>
          </div>
        </header>

        {/* Search & Directory Controls Bar */}
        <section className="bg-white rounded-2xl border-2 sm:border-3 border-[#233958] p-4 sm:p-5 shadow-[5px_5px_0_#233958] flex flex-col md:flex-row items-center justify-between gap-4">
          <form onSubmit={handleSearchSubmit} className="relative w-full md:max-w-xl">
            <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-[#233958]/60 pointer-events-none" />
            <input
              type="search"
              placeholder={
                isEvents
                  ? language === 'id'
                    ? 'Cari nama acara, lokasi festival, atau tema...'
                    : 'Search by event name, venue, or theme...'
                  : language === 'id'
                  ? 'Cari koleksi momen...'
                  : 'Search collections...'
              }
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              className="w-full pl-10 pr-24 py-2.5 rounded-xl border-2 border-[#233958] bg-[#FFF5DC]/50 focus:bg-white text-xs sm:text-sm font-bold text-[#233958] placeholder-[#233958]/50 focus:outline-hidden focus:ring-2 focus:ring-[#233958] transition-all"
            />
            {search && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="absolute right-14 top-1/2 -translate-y-1/2 p-1 text-[#233958]/60 hover:text-[#233958]"
                aria-label="Hapus pencarian"
              >
                <X className="w-4 h-4" />
              </button>
            )}
            <button
              type="submit"
              className="absolute right-1.5 top-1/2 -translate-y-1/2 px-3 py-1.5 rounded-lg bg-[#233958] hover:bg-[#1a2b40] text-white text-[11px] font-mono font-black uppercase tracking-wider transition-colors"
            >
              {language === 'id' ? 'Cari' : 'Find'}
            </button>
          </form>

          {/* Counts and Navigation Pill */}
          <div className="w-full md:w-auto flex items-center justify-between md:justify-end gap-3 text-xs font-mono font-black">
            <span className="px-3 py-1.5 rounded-xl bg-[#FFF5DC] border border-[#233958]/30 text-[#233958]">
              {loading
                ? language === 'id' ? 'Memuat data…' : 'Loading…'
                : `${totalCount} ${language === 'id' ? (isEvents ? 'Acara Ditemukan' : 'Koleksi') : (isEvents ? 'Events Found' : 'Collections')}`}
            </span>
            <Link
              href={isEvents ? '/collections' : '/events'}
              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border-2 border-[#233958] bg-white hover:bg-[#FFCF36] text-[#233958] transition-all shadow-[2px_2px_0_#233958]"
            >
              <span>{isEvents ? (language === 'id' ? 'Buka Koleksi' : 'Collections') : (language === 'id' ? 'Semua Acara' : 'All Events')}</span>
              <ArrowUpRight className="w-3.5 h-3.5" />
            </Link>
          </div>
        </section>

        {/* Content Area */}
        {loading ? (
          <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
            {[0, 1, 2].map((i) => (
              <div
                key={i}
                className="bg-white rounded-3xl border-2 sm:border-3 border-[#233958] p-5 shadow-[5px_5px_0_#233958] animate-pulse space-y-4"
              >
                <div className="aspect-video bg-gray-200 rounded-2xl border-2 border-[#233958]/20" />
                <div className="h-6 bg-gray-200 rounded-lg w-3/4" />
                <div className="h-4 bg-gray-200 rounded-lg w-1/2" />
                <div className="h-10 bg-gray-200 rounded-xl" />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="bg-white rounded-3xl border-2 sm:border-3 border-[#233958] p-8 sm:p-12 text-center shadow-[6px_6px_0_#233958] max-w-lg mx-auto">
            <div className="w-16 h-16 rounded-2xl bg-[#FFCF36] border-2 border-[#233958] text-[#233958] flex items-center justify-center mx-auto mb-4 shadow-[3px_3px_0_#233958]">
              <RefreshCw className="w-8 h-8 text-[#233958]" />
            </div>
            <span className="inline-block px-3 py-1 rounded-full text-[10px] font-mono font-black bg-[#233958] text-[#FFCF36] uppercase tracking-wider mb-2">
              KONEKSI SISTEM
            </span>
            <h2 className="text-xl font-black text-[#233958]">
              {language === 'id' ? 'Halaman Belum Berhasil Dimuat' : 'Could Not Load Event Gallery'}
            </h2>
            <p className="text-xs font-bold text-[#233958]/70 mt-2 leading-relaxed">
              {language === 'id'
                ? 'Terjadi kendala saat menghubungkan ke galeri foto. Silakan tekan tombol di bawah untuk mencoba kembali.'
                : 'Unable to reach the gallery server. Please check your network and try again.'}
            </p>
            <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => load(page, search)}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-6 py-3 rounded-xl border-2 border-[#233958] bg-[#FFCF36] hover:bg-[#ffe066] text-[#233958] text-xs font-black uppercase tracking-wider shadow-[3px_3px_0_#233958] transition-all cursor-pointer"
              >
                <RefreshCw className="w-4 h-4" />
                <span>{language === 'id' ? 'Muat Ulang Halaman' : 'Try Again'}</span>
              </button>
              <Link
                href="/"
                className="w-full sm:w-auto inline-flex items-center justify-center px-6 py-3 rounded-xl border-2 border-[#233958] bg-[#233958] hover:bg-[#1a2b40] text-white text-xs font-black uppercase tracking-wider shadow-[3px_3px_0_#233958] transition-all"
              >
                {language === 'id' ? 'Ke Beranda' : 'Go Home'}
              </Link>
            </div>
          </div>
        ) : items.length === 0 ? (
          <div className="bg-white rounded-3xl border-2 sm:border-3 border-[#233958] p-8 sm:p-12 text-center shadow-[6px_6px_0_#233958] max-w-lg mx-auto">
            <div className="w-16 h-16 rounded-2xl bg-[#FFF5DC] border-2 border-[#233958] text-[#233958] flex items-center justify-center mx-auto mb-4 shadow-[3px_3px_0_#233958]">
              <Camera className="w-8 h-8 text-[#233958]" />
            </div>
            <span className="inline-block px-3 py-1 rounded-full text-[10px] font-mono font-black bg-[#FFCF36] text-[#233958] uppercase tracking-wider mb-2">
              {search ? (language === 'id' ? 'HASIL PENCARIAN' : 'SEARCH RESULT') : (language === 'id' ? 'GALERI KOSONG' : 'NO EVENTS')}
            </span>
            <h2 className="text-xl font-black text-[#233958]">
              {search
                ? language === 'id'
                  ? 'Tidak ada acara yang cocok.'
                  : 'No matching events found.'
                : language === 'id'
                ? 'Belum ada acara publik yang tersedia.'
                : 'No public events available yet.'}
            </h2>
            <p className="text-xs font-bold text-[#233958]/70 mt-2 leading-relaxed">
              {search
                ? language === 'id'
                  ? 'Coba gunakan kata kunci nama acara atau lokasi yang berbeda.'
                  : 'Try searching with different keywords or location.'
                : language === 'id'
                ? 'Dokumentasi acara resmi akan muncul di sini segera setelah penyelenggara membagikannya.'
                : 'Public event galleries will appear here as soon as organizers publish them.'}
            </p>
            {search && (
              <button
                type="button"
                onClick={handleClearSearch}
                className="mt-6 inline-flex items-center justify-center px-5 py-2.5 rounded-xl border-2 border-[#233958] bg-[#FFCF36] hover:bg-[#ffe066] text-[#233958] text-xs font-black uppercase tracking-wider shadow-[2px_2px_0_#233958] transition-all cursor-pointer"
              >
                {language === 'id' ? 'Hapus Filter Pencarian' : 'Clear Search'}
              </button>
            )}
          </div>
        ) : (
          <div className="space-y-8">
            {/* Event Cards Grid */}
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6 sm:gap-7">
              {items.map((item) => {
                const event = item as EventItem;
                const collection = item as CollectionItem;
                const cover = item.coverUrl
                  ? (item.coverUrl.startsWith('http') ? item.coverUrl : `${API_BASE}${item.coverUrl}`)
                  : null;

                return (
                  <article
                    key={item.id}
                    className="group bg-white rounded-3xl border-2 sm:border-3 border-[#233958] shadow-[6px_6px_0_#233958] hover:shadow-[10px_10px_0_#233958] hover:-translate-y-1 transition-all flex flex-col justify-between overflow-hidden"
                  >
                    {/* Event Cover Photo Container */}
                    <div className="relative aspect-video w-full bg-[#1A2634] overflow-hidden border-b-2 border-[#233958]">
                      {cover ? (
                        <img
                          src={cover}
                          alt={item.title}
                          loading="lazy"
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                        />
                      ) : (
                        <div className="w-full h-full flex flex-col items-center justify-center p-6 text-center bg-radial from-[#2a4365] to-[#111B27] text-white">
                          <Camera className="w-12 h-12 text-[#FFCF36] mb-2" />
                          <span className="text-xs font-mono font-bold text-gray-300">
                            CAM. DOKUMENTASI RESMI
                          </span>
                        </div>
                      )}

                      {/* Top Badges */}
                      <div className="absolute top-3 left-3 right-3 flex items-center justify-between gap-2 pointer-events-none">
                        <span className="px-2.5 py-1 rounded-full bg-[#233958]/90 backdrop-blur-xs text-[#FFCF36] text-[10px] font-mono font-black uppercase tracking-wider border border-white/20">
                          {isEvents ? 'PUBLIC EVENT' : 'COLLECTION'}
                        </span>
                        <span className="px-2.5 py-1 rounded-full bg-emerald-500 text-[#233958] text-[10px] font-mono font-black uppercase flex items-center gap-1 shadow-xs">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{language === 'id' ? 'Aktif' : 'Active'}</span>
                        </span>
                      </div>

                      {/* Bottom Media Counter Chip */}
                      <div className="absolute bottom-3 left-3 px-3 py-1 rounded-xl bg-black/75 backdrop-blur-sm text-white text-[11px] font-mono font-bold flex items-center gap-1.5 border border-white/20">
                        <ImageIcon className="w-3.5 h-3.5 text-[#FFCF36]" />
                        <span>
                          {isEvents ? (event.mediaCount ?? 0) : (collection.eventsCount ?? 0)}{' '}
                          {language === 'id'
                            ? (isEvents ? 'Foto & Video' : 'Acara')
                            : (isEvents ? 'Photos & Videos' : 'Events')}
                        </span>
                      </div>
                    </div>

                    {/* Card Information Body */}
                    <div className="p-5 sm:p-6 flex-1 flex flex-col justify-between space-y-4">
                      <div className="space-y-2">
                        <div className="flex items-center gap-2 text-[10px] font-mono font-black text-[#5076AE] uppercase tracking-wider">
                          <span>{isEvents ? (event.collection?.title || 'CAM. EVENT VAULT') : 'CURATED COLLECTION'}</span>
                        </div>

                        <h2 className="text-lg sm:text-xl font-black text-[#233958] tracking-tight group-hover:text-[#5076AE] transition-colors leading-snug">
                          <Link href={`/${kind}/${item.slug}`}>
                            {item.title}
                          </Link>
                        </h2>

                        {item.description && (
                          <p className="text-xs font-bold text-[#233958]/70 line-clamp-2 leading-relaxed">
                            {item.description}
                          </p>
                        )}
                      </div>

                      {/* Metadata Row (Date & Location) */}
                      {isEvents && (
                        <div className="pt-3 border-t border-[#233958]/10 flex flex-wrap items-center gap-3 text-xs font-bold text-[#233958]/80">
                          {event.date && (
                            <span className="flex items-center gap-1.5 font-mono text-[11px]">
                              <Calendar className="w-3.5 h-3.5 text-[#233958]" />
                              <span>
                                {(() => {
                                  try {
                                    const d = new Date(event.date);
                                    return !isNaN(d.getTime())
                                      ? d.toLocaleDateString(language === 'id' ? 'id-ID' : 'en-GB', {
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
                            <span className="flex items-center gap-1.5 font-mono text-[11px] truncate max-w-[150px]">
                              <MapPin className="w-3.5 h-3.5 text-[#233958] shrink-0" />
                              <span className="truncate">{event.location}</span>
                            </span>
                          )}
                        </div>
                      )}

                      {/* Card Action Buttons */}
                      <div className="pt-2 flex items-center gap-2">
                        <Link
                          href={`/${kind}/${item.slug}`}
                          className="flex-1 inline-flex items-center justify-center gap-2 py-2.5 px-4 rounded-xl border-2 border-[#233958] bg-[#233958] hover:bg-[#1a2b40] text-white text-xs font-black uppercase tracking-wider shadow-[2px_2px_0_#233958] transition-all"
                        >
                          <span>{language === 'id' ? 'Buka Galeri Foto' : 'Open Gallery'}</span>
                          <ArrowRight className="w-3.5 h-3.5 text-[#FFCF36]" />
                        </Link>
                        {isEvents && (
                          <Link
                            href={`/events/${item.slug}`}
                            className="p-2.5 rounded-xl border-2 border-[#233958] bg-[#FFCF36] hover:bg-[#ffe066] text-[#233958] shadow-[2px_2px_0_#233958] transition-all"
                            title="Cari foto saya dengan wajah di acara ini"
                          >
                            <Sparkles className="w-4 h-4 text-[#233958]" />
                          </Link>
                        )}
                      </div>
                    </div>
                  </article>
                );
              })}
            </div>

            {/* Pagination Controls */}
            {totalPages > 1 && (
              <div className="bg-white rounded-2xl border-2 sm:border-3 border-[#233958] p-4 shadow-[4px_4px_0_#233958] flex flex-col sm:flex-row items-center justify-between gap-4">
                <span className="text-xs font-mono font-bold text-[#233958]/70">
                  {language === 'id'
                    ? `Halaman ${page} dari ${totalPages} (${totalCount} item)`
                    : `Page ${page} of ${totalPages} (${totalCount} items)`}
                </span>

                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page <= 1}
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border-2 border-[#233958] bg-white hover:bg-[#FFF5DC] text-[#233958] text-xs font-mono font-black uppercase disabled:opacity-40 disabled:cursor-not-allowed shadow-[1px_1px_0_#233958] transition-all"
                  >
                    <ChevronLeft className="w-3.5 h-3.5" />
                    <span>{language === 'id' ? 'Sebelumnya' : 'Prev'}</span>
                  </button>

                  <div className="flex items-center gap-1">
                    {Array.from({ length: totalPages }, (_, idx) => idx + 1)
                      .filter((pNum) => pNum === 1 || pNum === totalPages || Math.abs(pNum - page) <= 1)
                      .map((pNum) => (
                        <button
                          key={pNum}
                          type="button"
                          onClick={() => setPage(pNum)}
                          className={`w-8 h-8 rounded-xl border-2 border-[#233958] text-xs font-mono font-black transition-all shadow-[1px_1px_0_#233958] ${
                            pNum === page
                              ? 'bg-[#233958] text-[#FFCF36]'
                              : 'bg-white text-[#233958] hover:bg-[#FFCF36]/30'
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
                    className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border-2 border-[#233958] bg-white hover:bg-[#FFF5DC] text-[#233958] text-xs font-mono font-black uppercase disabled:opacity-40 disabled:cursor-not-allowed shadow-[1px_1px_0_#233958] transition-all"
                  >
                    <span>{language === 'id' ? 'Selanjutnya' : 'Next'}</span>
                    <ChevronRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </main>

      {/* User Login Modal */}
      <UserAuthModal
        isOpen={session.authOpen}
        onClose={session.closeAuth}
        currentUser={session.user}
        onUserSelected={session.selectUser}
      />

      {/* Face Search / Selfie Modal */}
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
