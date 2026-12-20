'use client';

import { useLanguage } from '../../components/LanguageProvider';

import React, { useState, useEffect, Suspense, useMemo } from 'react';
import { useSearchParams } from 'next/navigation';
import {
  Sparkles, Camera, Film, Image as ImageIcon, Sliders, Lock,
  Play, RefreshCw, AlertCircle, CheckCircle2, Clock, ArrowRight, Scan,
  Download, Filter, ChevronDown, Check, UserCheck, ShieldCheck, ArrowUpDown, ExternalLink, HardDrive
} from 'lucide-react';
import Navbar from '../../components/Navbar';
import StudioLoader from '../../components/StudioLoader';
import UserAuthModal from '../../components/UserAuthModal';
import SelfieModal from '../../components/SelfieModal';
import VideoModal from '../../components/VideoModal';
import LightboxModal from '../../components/LightboxModal';
import {
  User, MediaItem, PersonalStats, getPersonalMedia, getAllMedia,
  API_BASE, formatTimestamp, getMediaOriginalDownloadUrl
} from '../../lib/api';

function GalleryContent() {
  const { t, language } = useLanguage();
  const searchParams = useSearchParams();
  const initialTab = searchParams.get('tab') === 'all' ? 'all' : 'my';

  const [activeTab, setActiveTab] = useState<'my' | 'all'>(initialTab);
  const [user, setUser] = useState<User | null>(null);
  const [sensitivity, setSensitivity] = useState<number>(0.50);

  const [isAuthOpen, setIsAuthOpen] = useState(false);
  const [isSelfieOpen, setIsSelfieOpen] = useState(false);
  const [isQuickScanOpen, setIsQuickScanOpen] = useState(false);
  const [selectedVideo, setSelectedVideo] = useState<MediaItem | null>(null);
  const [selectedPhoto, setSelectedPhoto] = useState<MediaItem | null>(null);

  const [personalItems, setPersonalItems] = useState<MediaItem[]>([]);
  const [personalStats, setPersonalStats] = useState<PersonalStats | null>(null);
  const [allItems, setAllItems] = useState<MediaItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [isBatchDownloading, setIsBatchDownloading] = useState(false);

  // Filters & Sorting for Personal Matches
  const [personalFilter, setPersonalFilter] = useState<'ALL' | 'PHOTO' | 'VIDEO' | 'HIGH'>('ALL');
  const [sortBy, setSortBy] = useState<'best' | 'newest' | 'oldest'>('best');

  // Filter for All Media
  const [mediaFilter, setMediaFilter] = useState<'ALL' | 'PHOTO' | 'VIDEO'>('ALL');

  useEffect(() => {
    const saved = localStorage.getItem('event_user');
    if (saved) {
      try {
        setUser(JSON.parse(saved));
      } catch (e) {}
    } else if (initialTab === 'my') {
      setIsAuthOpen(true);
    }

    const handleAuth = (e: any) => {
      setUser(e.detail || null);
    };
    window.addEventListener('auth-changed', handleAuth);
    return () => window.removeEventListener('auth-changed', handleAuth);
  }, []);

  useEffect(() => {
    if (activeTab === 'my') {
      if (user?.hasScannedFace) {
        loadPersonalMedia(user.id, sensitivity);
      }
    } else {
      loadAllMedia();
    }
  }, [activeTab, user?.id, user?.hasScannedFace, sensitivity]);

  const loadPersonalMedia = async (userId: string, sens: number) => {
    setLoading(true);
    try {
      const res = await getPersonalMedia(userId, sens);
      if (res.locked) {
        if (user) {
          const updated = { ...user, hasScannedFace: false };
          setUser(updated);
          localStorage.setItem('event_user', JSON.stringify(updated));
        }
      } else {
        setPersonalItems(res.items || []);
        if (res.stats) {
          setPersonalStats(res.stats);
        }
        if (res.user && res.user.avatarUrl && user && user.avatarUrl !== res.user.avatarUrl) {
          const updated = { ...user, avatarUrl: res.user.avatarUrl };
          setUser(updated);
          localStorage.setItem('event_user', JSON.stringify(updated));
        }
      }
    } catch (e) {
      console.warn('Personal media load error:', e);
    } finally {
      setLoading(false);
    }
  };

  const loadAllMedia = async () => {
    setLoading(true);
    try {
      const res = await getAllMedia(1, 100);
      setAllItems(res.items || []);
    } catch (e) {
      console.warn('All media load error:', e);
    } finally {
      setLoading(false);
    }
  };

  const handleUserSelected = (u: User) => {
    setUser(u);
    localStorage.setItem('event_user', JSON.stringify(u));
  };

  const handleSelfieSuccess = (updatedUser?: User) => {
    if (updatedUser) {
      setUser(updatedUser);
      localStorage.setItem('event_user', JSON.stringify(updatedUser));
      loadPersonalMedia(updatedUser.id, sensitivity);
    } else if (user) {
      const updated = { ...user, hasScannedFace: true };
      setUser(updated);
      localStorage.setItem('event_user', JSON.stringify(updated));
      loadPersonalMedia(user.id, sensitivity);
    }
  };

  // Filter & Sort Personal Items
  const filteredPersonal = useMemo(() => {
    let result = [...personalItems];

    if (personalFilter === 'PHOTO') {
      result = result.filter((i) => i.type === 'PHOTO');
    } else if (personalFilter === 'VIDEO') {
      result = result.filter((i) => i.type === 'VIDEO');
    } else if (personalFilter === 'HIGH') {
      result = result.filter((i) => (i.confidenceScore || 0) >= 80);
    }

    if (sortBy === 'best') {
      result.sort((a, b) => (b.confidenceScore || 0) - (a.confidenceScore || 0));
    } else if (sortBy === 'newest') {
      result.sort((a, b) => b.id - a.id);
    } else if (sortBy === 'oldest') {
      result.sort((a, b) => a.id - b.id);
    }

    return result;
  }, [personalItems, personalFilter, sortBy]);

  const filteredAll = useMemo(() => {
    if (mediaFilter === 'ALL') return allItems;
    return allItems.filter((item) => item.type === mediaFilter);
  }, [allItems, mediaFilter]);

  // Batch download all matched photos
  const handleBatchDownload = async () => {
    if (filteredPersonal.length === 0 || isBatchDownloading) return;
    setIsBatchDownloading(true);

    try {
      for (let i = 0; i < filteredPersonal.length; i++) {
        const item = filteredPersonal[i];
        const link = document.createElement('a');
        link.href = item.driveDownloadUrl || getMediaOriginalDownloadUrl(item.id);
        link.target = '_blank';
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
        await new Promise((res) => setTimeout(res, 350));
      }
    } catch (e) {
      console.warn('Batch download notice:', e);
    } finally {
      setIsBatchDownloading(false);
    }
  };

  /* ─── Loading state ─── */
  const Spinner = () => (
    <StudioLoader
      variant="section"
      label={t("Finding your event moments…")}
      caption="PowerPlay 3.0 · CAM."
    />
  );

  /* ─── Friendly Mode Label ─── */
  const sensitivityModeLabel =
    sensitivity <= 0.42
      ? t('Accurate Mode')
      : sensitivity <= 0.52
      ? t('Standard Mode')
      : t('Broad Mode');

  /* ─── Media card (Contact Frame) ─── */
  const MediaCard = ({ item, personal }: { item: MediaItem; personal?: boolean }) => {
    const score = item.confidenceScore || 0;
    const badgeColor =
      score >= 85
        ? 'bg-emerald-700 text-white border-emerald-500/30'
        : score >= 70
        ? 'bg-ink text-white border-white/20'
        : 'bg-amber-600 text-white border-amber-400/30';

    return (
      <div
        role="button" tabIndex={0} aria-label={`${t("Open photo")} ${item.id}`} onKeyDown={(event) => { if (event.key === "Enter" || event.key === " ") { event.preventDefault(); if (item.type === "VIDEO") setSelectedVideo(item); else setSelectedPhoto(item); } }} className="contact-frame group cursor-pointer flex flex-col transition-all hover:shadow-photo-lift"
        onClick={() => {
          if (item.type === 'VIDEO') setSelectedVideo(item);
          else setSelectedPhoto(item);
        }}
      >
        <div className="relative aspect-square w-full overflow-hidden bg-ink rounded-xs">
          <img
            src={`${API_BASE}${item.thumbnailUrl}`}
            alt={`Media ${item.id}`}
            className="w-full h-full object-cover group-hover:scale-103 transition-transform duration-300"
          />

          {/* Top Badges */}
          <div className="absolute top-2 left-2 right-2 flex items-center justify-between pointer-events-none">
            {personal && item.confidenceScore !== null && item.confidenceScore !== undefined ? (
              <span
                className={`px-2 py-0.5 rounded-xs font-mono text-[9px] font-bold border flex items-center gap-1 shadow-xs ${badgeColor}`}
              >
                <span className="w-1.5 h-1.5 rounded-full bg-paper animate-pulse" />
                <span>{item.confidenceScore}% {t("MATCH")}</span>
              </span>
            ) : !personal ? (
              <span className="px-1.5 py-0.5 rounded-xs bg-ink/75 text-white font-mono text-[8px] font-bold border border-white/10 flex items-center gap-1">
                {item.aiStatus === 'DONE' ? (
                  <span className="text-emerald-400">{t("INDEXED")}</span>
                ) : item.aiStatus === 'PROCESSING' ? (
                  <span className="text-vermilion flex items-center gap-1">
                    <RefreshCw className="w-2.5 h-2.5 animate-spin" /> {t("RUNNING")}
                  </span>
                ) : (
                  <span className="text-amber-300">{t("QUEUED")}</span>
                )}
              </span>
            ) : (
              <span />
            )}

            <div className="flex items-center gap-1">
              {item.driveUrl && (
                <span className="px-1.5 py-0.5 rounded-xs bg-emerald-700/90 text-white font-mono text-[8px] font-bold border border-emerald-400/30 flex items-center gap-0.5">
                  <HardDrive className="w-2.5 h-2.5" />
                  <span>HD</span>
                </span>
              )}
              <span className="p-1 rounded-xs bg-ink/75 text-white border border-white/10">
                {item.type === 'VIDEO' ? (
                  <Film className="w-3 h-3 text-vermilion" />
                ) : (
                  <ImageIcon className="w-3 h-3 text-white/80" />
                )}
              </span>
            </div>
          </div>

          {/* Quick Hover Full-Size Drive / Download Button */}
          <button type="button" aria-label={item.driveUrl ? 'Buka Full Size di Google Drive' : t("Download photo")}
            onClick={(e) => {
              e.stopPropagation();
              if (item.driveUrl) {
                window.open(item.driveUrl, '_blank', 'noopener,noreferrer');
                return;
              }
              const link = document.createElement('a');
              link.href = getMediaOriginalDownloadUrl(item.id);
              link.click();
            }}
            className="cam-icon-button absolute bottom-2 right-2 p-1.5 rounded-xs bg-ink/80 text-white hover:bg-vermilion hover:text-white transition-colors opacity-0 group-hover:opacity-100 shadow-photo border border-white/10"
            title={item.driveUrl ? 'Buka Full Size di Google Drive' : t("Download photo")}
          >
            {item.driveUrl ? <ExternalLink className="w-3 h-3" /> : <Download className="w-3 h-3" />}
          </button>

          {/* Video Play Overlay */}
          {item.type === 'VIDEO' && (
            <div className="absolute inset-0 flex items-center justify-center">
              <div className="w-10 h-10 rounded-full bg-vermilion text-white flex items-center justify-center shadow-photo group-hover:scale-110 transition-transform">
                <Play className="w-4 h-4 ml-0.5 fill-current" />
              </div>
            </div>
          )}
        </div>

        {/* Video Moments Row */}
        {item.type === 'VIDEO' && item.videoTimestamps && item.videoTimestamps.length > 0 && (
          <div className="pt-2 mt-1 border-t border-divider">
            <span className="editorial-caption text-[8px] text-ink-muted block mb-1">
              {t("MOMENTS IN VIDEO:")}
            </span>
            <div className="flex flex-wrap gap-1">
              {item.videoTimestamps.slice(0, 3).map((ts) => (
                <button
                  key={ts}
                  onClick={(e) => {
                    e.stopPropagation();
                    setSelectedVideo(item);
                  }}
                  className="px-1.5 py-0.5 rounded-xs bg-paper border border-divider hover:border-ink text-ink font-mono text-[9px] font-bold flex items-center gap-1 transition-colors"
                >
                  <Play className="w-2 h-2 fill-current text-vermilion" />
                  <span>{formatTimestamp(ts)}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Photo Frame Footer */}
        {item.type === 'PHOTO' && (
          <div className="pt-2 mt-0.5 flex items-center justify-between text-ink-muted">
            <span className="editorial-caption text-[8px]">{t("FRAME #")}{item.id}</span>
            <span className="editorial-caption text-[8px]">CAM. 400</span>
          </div>
        )}
      </div>
    );
  };

  return (
    <div className="cam-gallery-page flex-1 flex flex-col bg-paper text-ink min-h-screen">
      <Navbar
        user={user}
        onOpenAuth={() => setIsAuthOpen(true)}
        onOpenSelfie={() => user ? setIsSelfieOpen(true) : setIsAuthOpen(true)}
      />

      <main className="flex-1 max-w-7xl mx-auto px-6 sm:px-10 lg:px-12 pt-28 pb-20 w-full">
        {/* Compact Editorial Header & Primary Switcher */}
        <div className="flex flex-col md:flex-row md:items-end justify-between gap-6 pb-6 mb-8 border-b border-divider">
          <div>
            <span className="editorial-caption text-vermilion font-bold">{t("Event Gallery")}</span>
            <h1 className="headline-section text-ink mt-1">{t("Photo & Video Archive")}</h1>
          </div>

          {/* Primary View Switcher */}
          <div className="flex items-center gap-1 p-1 bg-paper-pure border border-divider rounded-xs self-start md:self-auto">
            <button
              aria-pressed={activeTab === 'my'}
              onClick={() => setActiveTab('my')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xs text-xs font-bold uppercase tracking-wider transition-all ${
                activeTab === 'my'
                  ? 'bg-ink text-paper shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <Sparkles className="w-3.5 h-3.5 text-vermilion" />
              <span>{t("My Matched Media")}</span>
              {user?.hasScannedFace && personalItems.length > 0 && (
                <span className="px-1.5 py-0.2 rounded-xs bg-vermilion text-white text-[9px] font-mono">
                  {personalItems.length}
                </span>
              )}
            </button>

            <button
              aria-pressed={activeTab === 'all'}
              onClick={() => setActiveTab('all')}
              className={`flex items-center gap-2 px-3.5 py-1.5 rounded-xs text-xs font-bold uppercase tracking-wider transition-all ${
                activeTab === 'all'
                  ? 'bg-ink text-paper shadow-xs'
                  : 'text-ink-muted hover:text-ink'
              }`}
            >
              <ImageIcon className="w-3.5 h-3.5" />
              <span>{t("All Event Media")}</span>
            </button>
          </div>
        </div>

        {/* ── MY TAB (PERSONAL GALLERY) ── */}
        {activeTab === 'my' && (
          <div>
            {!user ? (
              /* State: Not Signed In */
              <div className="contact-frame max-w-sm mx-auto p-8 text-center my-12 bg-paper-pure">
                <div className="w-12 h-12 rounded-xs bg-paper border border-divider flex items-center justify-center mx-auto mb-4 text-vermilion">
                  <Camera className="w-6 h-6" />
                </div>
                <span className="editorial-caption text-vermilion font-bold">{t("AUTHENTICATION REQUIRED")}</span>
                <h3 className="text-lg font-bold text-ink mt-1 mb-2">{t("Sign in to unlock your media")}</h3>
                <p className="text-xs text-ink-muted mb-6 leading-relaxed">
                  {t("Sign in to automatically find all your photos and videos from this event.")}
                </p>
                <button
                  onClick={() => setIsAuthOpen(true)}
                  className="btn-vermilion w-full text-xs uppercase tracking-wider font-bold py-2.5"
                >
                  <span>{t("Continue as Attendee")}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            ) : !user.hasScannedFace ? (
              /* State: Signed In but Face Not Bound */
              <div className="contact-frame max-w-lg mx-auto p-8 text-center my-12 bg-paper-pure border border-vermilion/40 shadow-photo">
                <div className="w-12 h-12 rounded-xs bg-vermilion-light border border-vermilion-border flex items-center justify-center mx-auto mb-4 text-vermilion">
                  <Camera className="w-6 h-6" />
                </div>
                <span className="editorial-caption text-vermilion font-bold">{t("ONE STEP AWAY")}</span>
                <h3 className="text-lg font-bold text-ink mt-1 mb-2">{t("Unlock Your Photos")}</h3>
                <p className="text-xs text-ink-mid mb-6 max-w-sm mx-auto leading-relaxed">
                  {t("Hi")} <strong className="text-ink">{user.name}</strong>!{' '}
                  {t("Take a quick selfie or upload your photo once to see all the event photos you appear in.")}
                </p>

                <div className="flex flex-col sm:flex-row items-center justify-center gap-3">
                  <button
                    onClick={() => setIsQuickScanOpen(true)}
                    className="btn-vermilion w-full sm:w-auto text-xs uppercase tracking-wider font-bold py-2.5 px-6 flex items-center justify-center gap-2"
                  >
                    <Scan className="w-3.5 h-3.5" />
                    <span>{t("Scan or Upload Photo")}</span>
                  </button>

                  <button
                    onClick={() => setIsSelfieOpen(true)}
                    className="btn-ghost w-full sm:w-auto text-xs uppercase tracking-wider font-bold py-2.5 px-5 flex items-center justify-center gap-2"
                  >
                    <Camera className="w-3.5 h-3.5" />
                    <span>{t("Open Photo Booth")}</span>
                  </button>
                </div>
              </div>
            ) : (
              /* State: Unlocked Personal Gallery with Rich Friendly Header */
              <div className="space-y-6">
                {/* Attendee Profile Banner */}
                <div className="contact-frame p-5 bg-paper-pure border border-divider shadow-xs flex flex-col lg:flex-row items-start lg:items-center justify-between gap-5">
                  <div className="flex items-center gap-4">
                    {/* User Avatar with Friendly Status Indicator */}
                    <div className="relative">
                      {user.avatarUrl ? (
                        <img
                          src={user.avatarUrl.startsWith('http') ? user.avatarUrl : `${API_BASE}${user.avatarUrl}`}
                          alt={user.name}
                          className="w-14 h-14 rounded-xs object-cover border border-divider shadow-photo bg-paper"
                        />
                      ) : (
                        <div className="w-14 h-14 rounded-xs bg-ink text-paper flex items-center justify-center font-bold text-lg font-mono">
                          {user.name.slice(0, 2).toUpperCase()}
                        </div>
                      )}
                      <span
                        className="absolute -bottom-1 -right-1 w-4 h-4 rounded-full bg-emerald-500 border-2 border-paper-pure flex items-center justify-center"
                        title={t("Face Matching Active")}
                      >
                        <span className="w-1.5 h-1.5 rounded-full bg-white animate-ping" />
                      </span>
                    </div>

                    <div>
                      <div className="flex items-center gap-2">
                        <h2 className="text-base font-bold text-ink">{user.name}</h2>
                        <span className="px-1.5 py-0.2 rounded-xs bg-ink/10 text-ink font-mono text-[9px] font-bold">
                          {t("ATTENDEE")}
                        </span>
                      </div>
                      <p className="text-xs text-ink-muted">{user.email}</p>
                      <div className="flex items-center gap-2 mt-1">
                        <span className="flex items-center gap-1 text-[10px] font-bold text-emerald-700">
                          <CheckCircle2 className="w-3 h-3" />
                          <span>{t("Face Matching Active")}</span>
                        </span>
                        <span className="text-ink-muted text-[10px]">•</span>
                        <span className="text-[10px] text-ink-muted font-mono">
                          {personalItems.length} {t("photos found")}
                        </span>
                      </div>
                    </div>
                  </div>

                  {/* Metrics Pills */}
                  <div className="flex items-center gap-2 w-full lg:w-auto overflow-x-auto pb-1 lg:pb-0">
                    <div className="px-3 py-2 rounded-xs bg-paper border border-divider flex flex-col">
                      <span className="editorial-caption text-[9px] text-ink-muted">{t("PHOTOS FOUND")}</span>
                      <span className="font-mono text-sm font-bold text-ink">{personalItems.length}</span>
                    </div>

                    <div className="px-3 py-2 rounded-xs bg-paper border border-divider flex flex-col">
                      <span className="editorial-caption text-[9px] text-ink-muted">{t("BEST MATCH")}</span>
                      <span className="font-mono text-sm font-bold text-emerald-700">
                        {personalStats?.topConfidence ? `${personalStats.topConfidence}%` : '--'}
                      </span>
                    </div>

                    <div className="px-3 py-2 rounded-xs bg-paper border border-divider flex flex-col">
                      <span className="editorial-caption text-[9px] text-ink-muted">{t("AVG MATCH")}</span>
                      <span className="font-mono text-sm font-bold text-ink">
                        {personalStats?.avgConfidence ? `${personalStats.avgConfidence}%` : '--'}
                      </span>
                    </div>
                  </div>

                  {/* Actions Buttons */}
                  <div className="flex items-center gap-2 w-full lg:w-auto justify-end border-t lg:border-t-0 pt-3 lg:pt-0 border-divider">
                    <button
                      onClick={() => setIsQuickScanOpen(true)}
                      className="px-3 py-2 rounded-xs bg-paper border border-divider hover:border-ink text-ink font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 transition-colors"
                      title={t("Update your photo")}
                    >
                      <Camera className="w-3.5 h-3.5 text-vermilion" />
                      <span>{t("Update Photo")}</span>
                    </button>

                    <button
                      onClick={() => setIsSelfieOpen(true)}
                      className="px-3 py-2 rounded-xs bg-paper border border-divider hover:border-ink text-ink font-bold text-xs uppercase tracking-wider flex items-center gap-1.5 transition-colors"
                      title={t("Open Photo Booth")}
                    >
                      <Sparkles className="w-3.5 h-3.5 text-vermilion" />
                      <span>{t("Photo Booth")}</span>
                    </button>

                    {personalItems.length > 0 && (
                      <button
                        onClick={handleBatchDownload}
                        disabled={isBatchDownloading}
                        className="btn-vermilion py-2 px-3 text-xs uppercase tracking-wider font-bold flex items-center gap-1.5"
                        title={t("Download all photos")}
                      >
                        {isBatchDownloading ? (
                          <>
                            <RefreshCw className="w-3.5 h-3.5 animate-spin" />
                            <span>{t("Downloading…")}</span>
                          </>
                        ) : (
                          <>
                            <Download className="w-3.5 h-3.5" />
                            <span>{t("Download All")}</span>
                          </>
                        )}
                      </button>
                    )}
                  </div>
                </div>

                {/* Friendly Search Range & Filtering Toolbar */}
                <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-4 p-4 rounded-xs bg-paper-pure border border-divider shadow-xs">
                  {/* Left: Search Range Presets */}
                  <div className="flex flex-col sm:flex-row sm:items-center gap-4">
                    <div className="flex items-center gap-2">
                      <Sliders className="w-4 h-4 text-vermilion shrink-0" />
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-xs font-bold text-ink uppercase tracking-wider">
                            {t("Search Range")}
                          </span>
                          <span className="px-1.5 py-0.2 rounded-xs bg-ink text-paper font-mono text-[10px] font-bold">
                            {sensitivityModeLabel}
                          </span>
                        </div>
                        <p className="text-[10px] text-ink-muted">
                          {t("Choose 'Broad' to find candid photos taken from afar or in groups")}
                        </p>
                      </div>
                    </div>

                    {/* Presets */}
                    <div className="flex items-center gap-1 bg-paper p-1 rounded-xs border border-divider">
                      {[
                        { label: t("Accurate"), val: 0.40 },
                        { label: t("Standard (Recommended)"), val: 0.50 },
                        { label: t("Broad Range"), val: 0.58 },
                      ].map((s) => (
                        <button
                          key={s.val}
                          onClick={() => setSensitivity(s.val)}
                          className={`px-2.5 py-1 rounded-xs text-[10px] font-bold uppercase tracking-wider transition-all ${
                            Math.abs(sensitivity - s.val) < 0.02
                              ? 'bg-ink text-paper shadow-xs'
                              : 'text-ink-muted hover:text-ink'
                          }`}
                        >
                          {s.label}
                        </button>
                      ))}
                    </div>
                  </div>

                  {/* Right: Format Filter & Sorter */}
                  <div className="flex items-center gap-3 border-t lg:border-t-0 pt-3 lg:pt-0 border-divider">
                    {/* Format filter pills */}
                    <div className="flex items-center gap-1">
                      {[
                        { id: 'ALL', label: t('All') },
                        { id: 'HIGH', label: t('High Match (≥80%)') },
                        { id: 'PHOTO', label: t('Photos') },
                        { id: 'VIDEO', label: t('Videos') },
                      ].map((f) => (
                        <button
                          key={f.id}
                          onClick={() => setPersonalFilter(f.id as any)}
                          className={`px-2.5 py-1 text-[11px] font-bold uppercase tracking-wider rounded-xs transition-all ${
                            personalFilter === f.id
                              ? 'bg-ink text-paper'
                              : 'text-ink-muted hover:text-ink bg-paper'
                          }`}
                        >
                          {f.label}
                        </button>
                      ))}
                    </div>

                    {/* Sort Dropdown */}
                    <div className="flex items-center gap-1 pl-2 border-l border-divider text-xs text-ink">
                      <ArrowUpDown className="w-3 h-3 text-ink-muted" />
                      <select
                        value={sortBy}
                        onChange={(e) => setSortBy(e.target.value as any)}
                        className="bg-paper border border-divider text-ink rounded-xs px-2 py-1 text-[11px] font-bold focus:outline-none focus:border-ink cursor-pointer"
                      >
                        <option value="best">{t("Highest Match")}</option>
                        <option value="newest">{t("Newest First")}</option>
                        <option value="oldest">{t("Oldest First")}</option>
                      </select>
                    </div>
                  </div>
                </div>

                {/* Grid or Empty State */}
                {loading ? (
                  <Spinner />
                ) : filteredPersonal.length > 0 ? (
                  <div>
                    <div className="flex items-center justify-between pb-2 mb-3">
                      <span className="editorial-caption text-ink font-bold text-xs">
                        {filteredPersonal.length} {t("EVENT PHOTOS FOUND")}
                      </span>
                      <span className="editorial-caption text-ink-muted text-xs">
                        {t("Sorted by")} {sortBy === 'best' ? t("Best Match") : t("Date")}
                      </span>
                    </div>

                    <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                      {filteredPersonal.map((item) => (
                        <MediaCard key={item.id} item={item} personal />
                      ))}
                    </div>
                  </div>
                ) : (
                  <div className="contact-frame max-w-lg mx-auto p-10 text-center my-8 bg-paper-pure border border-divider">
                    <div className="w-12 h-12 rounded-xs bg-paper border border-divider flex items-center justify-center mx-auto mb-3 text-ink-muted">
                      <AlertCircle className="w-6 h-6" />
                    </div>
                    <h3 className="text-sm font-bold text-ink uppercase mb-1">
                      {t("No Photos Found Yet")}
                    </h3>
                    <p className="text-xs text-ink-muted mb-6 leading-relaxed max-w-sm mx-auto">
                      {t("We haven't found photos matching your current photo yet. Try setting the search range to 'Broad Range' or upload a clearer front-facing selfie.")}
                    </p>

                    <div className="flex flex-col sm:flex-row items-center justify-center gap-2">
                      <button
                        onClick={() => setSensitivity(0.58)}
                        className="btn-vermilion w-full sm:w-auto text-xs uppercase font-bold py-2 px-4"
                      >
                        {t("Try Broad Range")}
                      </button>

                      <button
                        onClick={() => setIsQuickScanOpen(true)}
                        className="btn-ghost w-full sm:w-auto text-xs uppercase font-bold py-2 px-4"
                      >
                        {t("Update Photo / Try Sample")}
                      </button>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        )}

        {/* ── ALL TAB (ALL EVENT MEDIA) ── */}
        {activeTab === 'all' && (
          <div>
            {/* Filter Pills */}
            <div className="flex items-center gap-2 mb-6">
              {(['ALL', 'PHOTO', 'VIDEO'] as const).map((f) => (
                <button
                  key={f}
                  onClick={() => setMediaFilter(f)}
                  className={`px-3.5 py-1 text-xs font-bold uppercase tracking-wider rounded-xs border transition-all ${
                    mediaFilter === f
                      ? 'bg-ink text-paper border-ink'
                      : 'bg-paper-pure text-ink-muted border-divider hover:text-ink'
                  }`}
                >
                  {f === 'ALL' ? t("All Formats") : f === 'PHOTO' ? t("Photos Only") : t("Videos Only")}
                </button>
              ))}

              {!loading && filteredAll.length > 0 && (
                <span className="ml-auto editorial-caption text-ink-muted font-bold">
                  {filteredAll.length} {t("TOTAL ASSETS")}
                </span>
              )}
            </div>

            {loading ? (
              <Spinner />
            ) : filteredAll.length > 0 ? (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 lg:grid-cols-5 gap-4">
                {filteredAll.map((item) => (
                  <MediaCard key={item.id} item={item} />
                ))}
              </div>
            ) : (
              <div className="contact-frame max-w-sm mx-auto p-10 text-center my-8 bg-paper-pure">
                <ImageIcon className="w-8 h-8 text-ink-muted mx-auto mb-3" />
                <h3 className="text-sm font-bold text-ink uppercase mb-1">{t("Catalog Empty")}</h3>
                <p className="text-xs text-ink-muted">
                  {t("Media will appear once ingested via the admin dashboard.")}
                </p>
              </div>
            )}
          </div>
        )}
      </main>

      {/* Modals */}
      <UserAuthModal
        isOpen={isAuthOpen}
        onClose={() => setIsAuthOpen(false)}
        currentUser={user}
        onUserSelected={handleUserSelected}
      />

      {user && (
        <SelfieModal
          isOpen={isQuickScanOpen || isSelfieOpen}
          onClose={() => {
            setIsQuickScanOpen(false);
            setIsSelfieOpen(false);
          }}
          user={user}
          onSuccess={() => {
            setIsQuickScanOpen(false);
            setIsSelfieOpen(false);
            handleSelfieSuccess();
          }}
        />
      )}

      <VideoModal item={selectedVideo} onClose={() => setSelectedVideo(null)} />
      <LightboxModal item={selectedPhoto} onClose={() => setSelectedPhoto(null)} />
    </div>
  );
}

export default function GalleryPage() {
  const { t, language } = useLanguage();
  return (
    <Suspense
      fallback={
        <div className="flex-1 flex items-center justify-center text-xs text-ink-muted font-mono py-24">
          {t("LOADING ARCHIVE…")}
        </div>
      }
    >
      <GalleryContent />
    </Suspense>
  );
}
