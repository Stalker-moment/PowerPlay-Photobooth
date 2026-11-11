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
} from 'lucide-react';
import Navbar from './Navbar';
import UserAuthModal from './UserAuthModal';
import CamBoothModal from './CamBoothModal';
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
        setItems(res.items);
        setTotalCount(res.total);
        setTotalPages(res.totalPages);
        setPage(res.page);
      } else {
        const res = await getCollectionsPaged(targetPage, limit, searchTerm || undefined);
        setItems(res.items);
        setTotalCount(res.total);
        setTotalPages(res.totalPages);
        setPage(res.page);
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

  const title = isEvents
    ? language === 'id'
      ? 'Setiap acara, punya cerita.'
      : 'Every event has a story.'
    : language === 'id'
    ? 'Kenangan yang saling terhubung.'
    : 'Memories that belong together.';

  return (
    <div className="cam-page directory-page">
      <Navbar user={session.user} onOpenAuth={session.openAuth} onOpenSelfie={session.openBooth} />
      <main className="studio-container">
        <section className="directory-heading">
          <span className="studio-kicker">CAM. / {isEvents ? t('Events') : t('Collections')}</span>
          <h1>{title}</h1>
          <p>
            {isEvents
              ? t('Find your event. Rediscover the people, the photos, and the moments you were part of.')
              : t('A place for the stories that keep growing. Explore events, gathered into thoughtful collections.')}
          </p>
          <form onSubmit={handleSearchSubmit} className="directory-search">
            <Search size={18} />
            <label htmlFor="directory-search" className="sr-only">
              {t(isEvents ? 'Search events' : 'Search collections')}
            </label>
            <input
              id="directory-search"
              type="search"
              placeholder={t(
                isEvents
                  ? 'Search by event, location, or collection…'
                  : 'Search by collection or theme…'
              )}
              value={search}
              onChange={(e) => setSearch(e.target.value)}
            />
            {search && (
              <button type="button" onClick={handleClearSearch} aria-label={t('Clear search')}>
                <X size={16} />
              </button>
            )}
          </form>
        </section>

        <div className="directory-toolbar">
          <p role="status">
            {loading
              ? t('Loading…')
              : `${totalCount} ${t(isEvents ? 'events to explore' : 'collections to explore')}`}
          </p>
          <Link href={isEvents ? '/collections' : '/events'}>
            {t(isEvents ? 'Browse collections' : 'View all events')}
            <ArrowUpRight size={15} />
          </Link>
        </div>

        {loading ? (
          <div className="directory-grid" aria-busy="true" aria-label={t('Loading…')}>
            {[0, 1, 2, 3].map((i) => (
              <div className="directory-skeleton" key={i}>
                <div />
                <span />
                <span />
              </div>
            ))}
          </div>
        ) : error ? (
          <div className="cam-empty-state" role="alert">
            <RefreshCw size={27} />
            <h2>{t('We could not load this page.')}</h2>
            <p>{t('Your memories are not gone. Check your connection and try again.')}</p>
            <button className="studio-button" onClick={() => load(page, search)}>
              {t('Try again')}
              <ArrowRight size={15} />
            </button>
          </div>
        ) : items.length === 0 ? (
          <div className="cam-empty-state">
            {isEvents ? <Camera size={29} /> : <Layers size={29} />}
            <h2>
              {t(
                search
                  ? 'No results this time.'
                  : isEvents
                  ? 'The next story starts here.'
                  : 'Room for a new collection.'
              )}
            </h2>
            <p>
              {t(
                search
                  ? 'Try a different name, location, or theme.'
                  : isEvents
                  ? 'Public events will appear here when an organiser shares them.'
                  : 'Collections will appear here when an organiser creates one.'
              )}
            </p>
            {search ? (
              <button onClick={handleClearSearch} className="studio-button studio-button-outline">
                {t('Clear search')}
              </button>
            ) : (
              <Link className="studio-button studio-button-outline" href="/photobooth">
                {t('Make a memory in the meantime')}
                <ArrowUpRight size={15} />
              </Link>
            )}
          </div>
        ) : (
          <>
            <div className="directory-grid">
              {items.map((item) => {
                const event = item as EventItem;
                const collection = item as CollectionItem;
                return (
                  <Link key={item.id} href={`/${kind}/${item.slug}`} className="directory-card">
                    <div className="directory-cover">
                      {item.coverUrl ? (
                        <img
                          src={
                            item.coverUrl.startsWith('http')
                              ? item.coverUrl
                              : `${API_BASE}${item.coverUrl}`
                          }
                          alt=""
                          loading="lazy"
                        />
                      ) : (
                        <div className="directory-cover-placeholder">
                          {isEvents ? <Camera size={39} strokeWidth={1} /> : <Layers size={39} strokeWidth={1} />}
                          <span>CAM. / {isEvents ? 'MOMENTS' : 'COLLECTION'}</span>
                        </div>
                      )}
                      <span className="directory-count">
                        {isEvents ? event.mediaCount ?? 0 : collection.eventsCount ?? 0}{' '}
                        {t(isEvents ? 'Photos & videos' : 'Events')}
                      </span>
                      <span className="directory-card-arrow">
                        <ArrowUpRight size={19} />
                      </span>
                    </div>
                    <div className="directory-card-copy">
                      <span className="studio-kicker">
                        {isEvents
                          ? event.collection?.title || t('Event gallery')
                          : t('A collection of moments')}
                      </span>
                      <h2>{item.title}</h2>
                      {item.description && <p>{item.description}</p>}
                      <div className="directory-card-meta">
                        {isEvents ? (
                          <>
                            <span>
                              <Calendar size={13} />
                              {event.date
                                ? new Date(event.date).toLocaleDateString(
                                    language === 'id' ? 'id-ID' : 'en-GB',
                                    { day: 'numeric', month: 'short', year: 'numeric' }
                                  )
                                : t('Date to be announced')}
                            </span>
                            {event.location && (
                              <span>
                                <MapPin size={13} />
                                {event.location}
                              </span>
                            )}
                          </>
                        ) : (
                          <span>
                            {collection.totalMediaCount ?? 0} {t('Photos & videos')}
                          </span>
                        )}
                      </div>
                    </div>
                  </Link>
                );
              })}
            </div>

            {/* Server-Side Pagination Bar */}
            {totalPages > 1 && (
              <div className="mt-12 pt-6 border-t border-[#223751]/10 flex flex-col sm:flex-row items-center justify-between gap-4">
                <span className="text-xs font-mono text-gray-500">
                  {language === 'id'
                    ? `Menampilkan halaman ${page} dari ${totalPages} (${totalCount} item)`
                    : `Showing page ${page} of ${totalPages} (${totalCount} items)`}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    disabled={page <= 1}
                    className="flex items-center gap-1 px-3 py-1.5 rounded border border-gray-300 text-xs font-mono uppercase bg-white text-[#223751] hover:bg-gray-50 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                  >
                    <ChevronLeft size={14} />
                    <span>{language === 'id' ? 'Sebelumnya' : 'Previous'}</span>
                  </button>

                  <div className="flex items-center gap-1">
                    {Array.from({ length: totalPages }, (_, idx) => idx + 1)
                      .filter((pNum) => pNum === 1 || pNum === totalPages || Math.abs(pNum - page) <= 1)
                      .map((pNum) => (
                        <button
                          key={pNum}
                          type="button"
                          onClick={() => setPage(pNum)}
                          className={`w-8 h-8 rounded text-xs font-mono font-bold transition-all ${
                            pNum === page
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
                    onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                    disabled={page >= totalPages}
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
      </main>
      <UserAuthModal
        isOpen={session.authOpen}
        onClose={session.closeAuth}
        currentUser={session.user}
        onUserSelected={session.selectUser}
      />
      {session.user && (
        <CamBoothModal
          isOpen={session.boothOpen}
          onClose={session.closeBooth}
          user={session.user}
          onSuccess={session.onLinked}
        />
      )}
    </div>
  );
}
