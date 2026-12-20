'use client';

import { useLanguage } from '../../../components/LanguageProvider';
import { useEffect, useState, use, useCallback } from 'react';
import Link from 'next/link';
import {
  Calendar,
  MapPin,
  Share2,
  Check,
  Layers,
  ArrowLeft,
  ChevronRight,
  UserCheck,
  Camera,
  ArrowUpRight,
  ChevronLeft,
  Image as ImageIcon,
  Film,
  Grid,
} from 'lucide-react';
import Navbar from '../../../components/Navbar';
import StudioLoader from '../../../components/StudioLoader';
import UserAuthModal from '../../../components/UserAuthModal';
import SelfieModal from '../../../components/SelfieModal';
import LightboxModal from '../../../components/LightboxModal';
import {
  API_BASE,
  getCollection,
  getCollectionMedia,
  getAuthUser,
  CollectionItem,
  MediaItem,
  User,
} from '../../../lib/api';

interface PageProps {
  params: Promise<{ slug: string }>;
}

export default function CollectionDetailPage({ params }: PageProps) {
  const { t, language } = useLanguage();
  const resolvedParams = use(params);
  const slug = resolvedParams.slug;

  const [collection, setCollection] = useState<CollectionItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  // Active view tab: 'events' | 'photos'
  const [activeTab, setActiveTab] = useState<'events' | 'photos'>('events');

  // Media tab state
  const [mediaItems, setMediaItems] = useState<MediaItem[]>([]);
  const [mediaPage, setMediaPage] = useState(1);
  const [mediaLimit] = useState(24);
  const [mediaTotal, setMediaTotal] = useState(0);
  const [mediaTotalPages, setMediaTotalPages] = useState(1);
  const [mediaLoading, setMediaLoading] = useState(false);
  const [mediaFilter, setMediaTypeFilter] = useState<'ALL' | 'PHOTO' | 'VIDEO'>('ALL');
  const [selectedMedia, setSelectedMedia] = useState<MediaItem | null>(null);

  // User auth state
  const [user, setUser] = useState<User | null>(null);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [showSelfieModal, setShowSelfieModal] = useState(false);

  useEffect(() => {
    setUser(getAuthUser());
    const onAuthChange = (e: any) => setUser(e.detail);
    window.addEventListener('auth-changed', onAuthChange);
    return () => window.removeEventListener('auth-changed', onAuthChange);
  }, []);

  useEffect(() => {
    if (!slug) return;
    setLoading(true);
    getCollection(slug)
      .then((data) => {
        setCollection(data);
        setError(null);
      })
      .catch((err) => {
        console.error(err);
        setError(t("This collection is unavailable."));
      })
      .finally(() => setLoading(false));
  }, [slug]);

  // Load collection media when in 'photos' tab
  const loadMedia = useCallback((p = mediaPage, type = mediaFilter) => {
    if (!slug) return;
    setMediaLoading(true);
    getCollectionMedia(slug, p, mediaLimit, type === 'ALL' ? undefined : type)
      .then((res) => {
        setMediaItems(res.items);
        setMediaTotal(res.total);
        setMediaTotalPages(res.totalPages);
        setMediaPage(res.page);
      })
      .catch((err) => {
        console.error('Failed to load collection media:', err);
      })
      .finally(() => setMediaLoading(false));
  }, [slug, mediaLimit, mediaPage, mediaFilter]);

  useEffect(() => {
    if (activeTab === 'photos') {
      loadMedia(mediaPage, mediaFilter);
    }
  }, [activeTab, mediaPage, mediaFilter, loadMedia]);

  const handleCopyLink = async () => {
    if (typeof window === 'undefined') return;
    try { await navigator.clipboard.writeText(window.location.href); } catch { setCopied(false); return; }
    setCopied(true);
    setTimeout(() => setCopied(false), 2500);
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

  if (loading) {
    return (
      <main className="cam-page cam-existing-page min-h-screen bg-[#FAF4E6] text-[#1D304D]">
        <Navbar user={user} onOpenAuth={() => setShowAuthModal(true)} onOpenSelfie={handleOpenBooth} />
        <StudioLoader variant="section" className="py-24" label={t("Loading collections…")} />
      </main>
    );
  }

  if (error || !collection) {
    return (
      <main className="cam-page cam-existing-page min-h-screen bg-[#FAF7F0] text-[#1E2D4D]">
        <Navbar user={user} onOpenAuth={() => setShowAuthModal(true)} onOpenSelfie={handleOpenBooth} />
        <div className="max-w-2xl mx-auto px-6 py-28 text-center">
          <h1 className="text-3xl font-black mb-4 text-[#1E2D4D]">{t("Collection not found")}</h1>
          <p className="text-xs font-bold text-[#1E2D4D]/70 mb-8">{error || t("We could not find this collection.")}</p>
          <Link
            href="/collections"
            className="inline-flex items-center gap-2 px-6 py-3 bg-[#425D9A] text-white border border-[#2B2B2B]/12 rounded-xl font-mono text-xs font-black uppercase tracking-wider shadow-xs hover:bg-[#16223C] transition-colors"
          >
            <ArrowLeft size={16} /> {t("View all collections")}
          </Link>
        </div>
      </main>
    );
  }

  return (
    <main className="cam-page cam-existing-page min-h-screen bg-[#FAF7F0] text-[#1E2D4D] font-sans pb-24">
      <Navbar user={user} onOpenAuth={() => setShowAuthModal(true)} onOpenSelfie={handleOpenBooth} />

      {/* Breadcrumb Navigation */}
      <div className="border-b border-[#2B2B2B]/10 bg-[#FAF7F0]">
        <div className="max-w-7xl mx-auto px-6 py-3 flex items-center gap-2 text-xs font-mono text-[#1E2D4D]/70 overflow-x-auto">
          <Link href="/" className="hover:text-[#1E2D4D] font-bold transition-colors">{t("Home")}</Link>
          <ChevronRight size={13} className="text-[#1E2D4D]" />
          <Link href="/collections" className="hover:text-[#1E2D4D] font-bold transition-colors">{t("Collections")}</Link>
          <ChevronRight size={13} className="text-[#1E2D4D]" />
          <span className="text-[#1E2D4D] font-black truncate">{collection.title}</span>
        </div>
      </div>

      {/* Collection Hero */}
      <section className="border-b border-[#2B2B2B]/10 bg-[#FAF7F0]">
        <div className="max-w-7xl mx-auto px-6 pt-10 pb-12">
          <div className="flex flex-col lg:flex-row lg:items-start lg:justify-between gap-8">
            <div className="flex-1 max-w-3xl">
              <div className="inline-flex items-center gap-1.5 px-3 py-1 bg-[#FFD100] border border-[#2B2B2B]/14 text-[#1E2D4D] rounded-full text-xs font-mono font-black mb-4 shadow-2xs uppercase tracking-wider">
                <Layers size={13} />
                <span>{t("A collection of moments")}</span>
              </div>

              <h1 className="text-3xl md:text-5xl font-black leading-tight tracking-tight text-[#1E2D4D] mb-4">
                {collection.title}
              </h1>

              {collection.description && (
                <p className="text-base text-[#1E2D4D]/80 font-bold leading-relaxed mb-6 max-w-2xl">
                  {collection.description}
                </p>
              )}

              {collection.organizer && (
                <div className="flex items-center gap-2 text-xs font-mono font-bold text-[#1E2D4D]/80">
                  <UserCheck size={15} className="text-[#1E2D4D]" />
                  <span>{t("Curated by:")}{" "}<strong>{collection.organizer.name}</strong></span>
                </div>
              )}
            </div>

            {/* Actions */}
            <div className="flex flex-col sm:flex-row lg:flex-col items-stretch gap-3 min-w-[220px]">
              <button
                onClick={handleCopyLink}
                className="flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-[#2B2B2B]/12 bg-white text-[#1E2D4D] hover:bg-white text-xs font-mono font-black uppercase tracking-wider transition-all shadow-xs cursor-pointer"
              >
                {copied ? <Check size={16} className="text-emerald-600" /> : <Share2 size={16} />}
                <span>{copied ? t("Link copied!") : t("Share collection")}</span>
              </button>

              <button
                onClick={handleOpenBooth}
                className="flex items-center justify-center gap-2 px-5 py-3 rounded-xl border border-[#2B2B2B]/12 bg-[#FFD100] text-[#1E2D4D] hover:bg-[#F2C600] text-xs font-mono font-black uppercase tracking-wider transition-all shadow-xs cursor-pointer"
              >
                <Camera size={16} />
                <span>Photobooth</span>
              </button>
            </div>
          </div>

          {/* Stats Bar */}
          <div className="mt-8 p-4 bg-white rounded-2xl border border-[#2B2B2B]/12 shadow-sm inline-flex flex-wrap items-center gap-6 sm:gap-10 text-xs font-mono">
            <div>
              <span className="text-[#1E2D4D]/70 uppercase tracking-widest block text-[10px] font-bold">{t("Events in this collection")}</span>
              <span className="text-xl font-black text-[#1E2D4D]">{collection.eventsCount || 0}</span>
            </div>
            <div className="w-px h-8 bg-[#1E2D4D]/20 hidden sm:block" />
            <div>
              <span className="text-[#1E2D4D]/70 uppercase tracking-widest block text-[10px] font-bold">{t("Photos & videos collected")}</span>
              <span className="text-xl font-black text-[#1E2D4D]">{collection.totalMediaCount || 0}</span>
            </div>
          </div>
        </div>
      </section>

      {/* Tabs Switcher: Events vs Photos */}
      <div className="max-w-7xl mx-auto px-6 mt-8">
        <div className="flex items-center gap-3 border-b border-[#2B2B2B]/15 pb-4">
          <button
            onClick={() => setActiveTab('events')}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-xl border border-[#2B2B2B]/12 text-xs font-mono uppercase tracking-wider transition-all cursor-pointer ${
              activeTab === 'events'
                ? 'bg-[#425D9A] text-white font-black shadow-xs'
                : 'bg-white text-[#1E2D4D] font-bold hover:bg-[#FFD100]/20 shadow-2xs'
            }`}
          >
            <Layers size={14} />
            <span>{language === 'id' ? `Daftar Acara (${collection.events?.length || 0})` : `Events (${collection.events?.length || 0})`}</span>
          </button>
          <button
            onClick={() => {
              setActiveTab('photos');
              setMediaPage(1);
            }}
            className={`flex items-center gap-2 px-5 py-2.5 rounded-xl border border-[#2B2B2B]/12 text-xs font-mono uppercase tracking-wider transition-all cursor-pointer ${
              activeTab === 'photos'
                ? 'bg-[#425D9A] text-white font-black shadow-xs'
                : 'bg-white text-[#1E2D4D] font-bold hover:bg-[#FFD100]/20 shadow-2xs'
            }`}
          >
            <Grid size={14} />
            <span>{language === 'id' ? `Semua Foto Koleksi (${collection.totalMediaCount || 0})` : `All Photos (${collection.totalMediaCount || 0})`}</span>
          </button>
        </div>
      </div>

      {/* Content for Active Tab */}
      <div className="max-w-7xl mx-auto px-6 mt-8">
        {activeTab === 'events' ? (
          <div>
            {!collection.events || collection.events.length === 0 ? (
              <div className="bg-white rounded-3xl border border-[#2B2B2B]/10 shadow-[0_14px_34px_-20px_rgba(24,34,52,0.14)] p-12 text-center max-w-xl mx-auto">
                <div className="w-16 h-16 rounded-2xl bg-[#FFD100] border border-[#2B2B2B]/12 text-[#1E2D4D] flex items-center justify-center mx-auto mb-4 shadow-xs">
                  <Layers size={32} />
                </div>
                <h3 className="text-xl font-black mb-2 text-[#1E2D4D]">{t("A new story is coming")}</h3>
                <p className="text-xs font-bold text-[#1E2D4D]/70 font-sans">
                  {t("The organiser has not added events to this collection yet.")}
                </p>
              </div>
            ) : (
              <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-6">
                {collection.events.map((ev) => (
                  <Link
                    key={ev.id}
                    href={`/events/${ev.slug}`}
                    className="group bg-white rounded-2xl overflow-hidden border border-[#2B2B2B]/12 shadow-sm hover:shadow-md hover:-translate-y-0.5 transition-all duration-300 flex flex-col"
                  >
                    <div className="relative aspect-[16/10] bg-[#FAF7F0] overflow-hidden border-b border-[#2B2B2B]/10">
                      {ev.coverUrl ? (
                        <img
                          src={ev.coverUrl.startsWith('http') ? ev.coverUrl : `${API_BASE}${ev.coverUrl}`}
                          alt={ev.title}
                          className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-500"
                          loading="lazy"
                        />
                      ) : (
                        <div className="w-full h-full flex items-center justify-center bg-[#1E2D4D]/5 text-gray-400">
                          <Camera size={32} />
                        </div>
                      )}
                      <div className="absolute bottom-3 right-3 px-2.5 py-1 bg-[#425D9A] text-white border border-[#2B2B2B]/14 rounded-md text-[10px] font-mono font-black uppercase">
                        {ev.mediaCount || 0} {t("Photos & videos")}
                      </div>
                    </div>

                    <div className="p-5 flex-1 flex flex-col justify-between">
                      <div>
                        <h3 className="text-lg font-black text-[#1E2D4D] group-hover:text-[#AD294F] transition-colors mb-2 line-clamp-1">
                          {ev.title}
                        </h3>
                        {ev.description && (
                          <p className="text-xs font-bold text-[#1E2D4D]/70 line-clamp-2 leading-relaxed mb-4">
                            {ev.description}
                          </p>
                        )}
                      </div>

                      <div className="pt-3 border-t border-[#2B2B2B]/10 flex items-center justify-between text-xs font-mono font-bold text-[#1E2D4D]/70">
                        <div className="flex items-center gap-1.5 truncate mr-2">
                          <Calendar size={13} className="text-[#1E2D4D] shrink-0" />
                          <span className="truncate">{formatDate(ev.date)}</span>
                        </div>
                        {ev.location && (
                          <div className="flex items-center gap-1.5 truncate max-w-[50%]">
                            <MapPin size={13} className="text-[#1E2D4D] shrink-0" />
                            <span className="truncate">{ev.location}</span>
                          </div>
                        )}
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        ) : (
          /* Photos Tab with Server-Side Pagination */
          <div>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4 mb-6">
              <div className="flex items-center gap-2">
                <button
                  onClick={() => {
                    setMediaTypeFilter('ALL');
                    setMediaPage(1);
                  }}
                  className={`px-3.5 py-1.5 rounded-xl border border-[#2B2B2B]/12 text-xs font-mono font-black uppercase tracking-wider transition-all cursor-pointer ${
                    mediaFilter === 'ALL'
                      ? 'bg-[#425D9A] text-white shadow-2xs'
                      : 'bg-white text-[#1E2D4D] hover:bg-[#FFD100]/20'
                  }`}
                >
                  {language === 'id' ? 'Semua Konten' : 'All Media'}
                </button>
                <button
                  onClick={() => {
                    setMediaTypeFilter('PHOTO');
                    setMediaPage(1);
                  }}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-[#2B2B2B]/12 text-xs font-mono font-black uppercase tracking-wider transition-all cursor-pointer ${
                    mediaFilter === 'PHOTO'
                      ? 'bg-[#425D9A] text-white shadow-2xs'
                      : 'bg-white text-[#1E2D4D] hover:bg-[#FFD100]/20'
                  }`}
                >
                  <ImageIcon size={13} />
                  <span>Foto</span>
                </button>
                <button
                  onClick={() => {
                    setMediaTypeFilter('VIDEO');
                    setMediaPage(1);
                  }}
                  className={`flex items-center gap-1.5 px-3.5 py-1.5 rounded-xl border border-[#2B2B2B]/12 text-xs font-mono font-black uppercase tracking-wider transition-all cursor-pointer ${
                    mediaFilter === 'VIDEO'
                      ? 'bg-[#425D9A] text-white shadow-2xs'
                      : 'bg-white text-[#1E2D4D] hover:bg-[#FFD100]/20'
                  }`}
                >
                  <Film size={13} />
                  <span>Video</span>
                </button>
              </div>

              <span className="text-xs font-mono text-gray-500">
                {language === 'id'
                  ? `${mediaTotal} item ditemukan`
                  : `${mediaTotal} items found`}
              </span>
            </div>

            {mediaLoading ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-3">
                {[...Array(12)].map((_, i) => (
                  <div key={i} className="aspect-square bg-gray-200 animate-pulse rounded-lg" />
                ))}
              </div>
            ) : mediaItems.length === 0 ? (
              <div className="bg-white rounded-3xl border border-[#2B2B2B]/10 p-12 text-center max-w-xl mx-auto shadow-[0_14px_34px_-20px_rgba(24,34,52,0.14)]">
                <div className="w-16 h-16 rounded-2xl bg-[#FFD100] border border-[#2B2B2B]/12 text-[#1E2D4D] flex items-center justify-center mx-auto mb-4 shadow-xs">
                  <ImageIcon size={32} />
                </div>
                <h3 className="text-lg font-black text-[#1E2D4D] mb-1">
                  {language === 'id' ? 'Belum ada foto dalam koleksi ini' : 'No photos in this collection yet'}
                </h3>
                <p className="text-xs font-bold text-[#1E2D4D]/70 font-sans">
                  {language === 'id' ? 'Foto dari acara-acara terkait akan otomatis tampil di sini.' : 'Photos from related events will show up here.'}
                </p>
              </div>
            ) : (
              <>
                <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-6 gap-4">
                  {mediaItems.map((item) => (
                    <div
                      key={item.id}
                      onClick={() => setSelectedMedia(item)}
                      className="group relative aspect-square bg-[#FAF7F0] rounded-2xl overflow-hidden border border-[#2B2B2B]/12 cursor-pointer shadow-xs hover:shadow-md hover:-translate-y-0.5 transition-all"
                    >
                      <img
                        src={`${API_BASE}${item.thumbnailUrl}`}
                        alt=""
                        loading="lazy"
                        className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                      />
                      {item.type === 'VIDEO' && (
                        <div className="absolute top-2 right-2 p-1 rounded-md bg-[#425D9A] text-white border border-[#2B2B2B]/14">
                          <Film size={12} />
                        </div>
                      )}
                    </div>
                  ))}
                </div>

                {/* Media Pagination Controls */}
                {mediaTotalPages > 1 && (
                  <div className="mt-10 pt-6 border-t border-[#223751]/10 flex flex-col sm:flex-row items-center justify-between gap-4">
                    <span className="text-xs font-mono text-gray-500">
                      {language === 'id'
                        ? `Halaman ${mediaPage} dari ${mediaTotalPages} (${mediaTotal} total item)`
                        : `Page ${mediaPage} of ${mediaTotalPages} (${mediaTotal} total items)`}
                    </span>
                    <div className="flex items-center gap-2">
                      <button
                        type="button"
                        onClick={() => setMediaPage((p) => Math.max(1, p - 1))}
                        disabled={mediaPage <= 1}
                        className="flex items-center gap-1 px-3 py-1.5 rounded border border-gray-300 text-xs font-mono uppercase bg-white text-[#223751] hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        <ChevronLeft size={14} />
                        <span>{language === 'id' ? 'Sebelumnya' : 'Previous'}</span>
                      </button>

                      <div className="flex items-center gap-1">
                        {Array.from({ length: mediaTotalPages }, (_, idx) => idx + 1)
                          .filter((pNum) => pNum === 1 || pNum === mediaTotalPages || Math.abs(pNum - mediaPage) <= 1)
                          .map((pNum) => (
                            <button
                              key={pNum}
                              type="button"
                              onClick={() => setMediaPage(pNum)}
                              className={`w-8 h-8 rounded text-xs font-mono font-bold transition-all ${
                                pNum === mediaPage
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
                        onClick={() => setMediaPage((p) => Math.min(mediaTotalPages, p + 1))}
                        disabled={mediaPage >= mediaTotalPages}
                        className="flex items-center gap-1 px-3 py-1.5 rounded border border-gray-300 text-xs font-mono uppercase bg-white text-[#223751] hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                      >
                        <span>{language === 'id' ? 'Selanjutnya' : 'Next'}</span>
                        <ChevronRight size={14} />
                      </button>
                    </div>
                  </div>
                )}
              </>
            )}
          </div>
        )}
      </div>

      {/* Lightbox Preview */}
      {selectedMedia && (
        <LightboxModal
          item={selectedMedia}
          onClose={() => setSelectedMedia(null)}
        />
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
        <SelfieModal
          isOpen={showSelfieModal}
          onClose={() => setShowSelfieModal(false)}
          user={user}
          onSuccess={() => {
            const current = getAuthUser();
            if (current) setUser({ ...current });
            setShowSelfieModal(false);
          }}
        />
      )}
    </main>
  );
}
