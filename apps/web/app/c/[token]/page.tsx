'use client';
import '../claim.css';

import React, { useState, useEffect, useRef, Suspense, use } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  Download, Sparkles, CheckCircle2, ShieldCheck, User, Phone, Mail, Lock,
  Film, Image as ImageIcon, Camera, ArrowRight, ExternalLink, AlertCircle,
  FileArchive, RefreshCw, Check, Share2, Smartphone, Volume2, VolumeX,
  QrCode, LogIn, Palette, Layers, Printer, Copy, ChevronDown,
  ChevronLeft, ChevronRight, LayoutGrid, Send, X, Info, UploadCloud
} from 'lucide-react';
import confetti from 'canvas-confetti';
import { useLanguage } from '../../../components/LanguageProvider';
import LanguageSwitcher from '../../../components/LanguageSwitcher';
import PowerPlayBrandLogo from '../../../components/PowerPlayBrandLogo';
import StudioLoader from '../../../components/StudioLoader';
import { flushPendingGalleryAnalytics, trackGalleryEvent } from '../../../lib/galleryAnalytics';
import { resolveFilterCss } from '../../../lib/photobooth/designs';
import {
  STORY_TEMPLATES,
  StoryTemplateId,
  generatePowerPlayStoryPoster,
} from '../../../lib/photobooth/storyTemplates';
import {
  PHOTOCARD_TEMPLATES,
  PhotocardTemplateId,
  generatePowerPlayPhotocard,
} from '../../../lib/photobooth/photocardTemplates';
import {
  PHOTO_OVERLAYS,
  PhotoOverlayId,
  renderPhotoWithOverlay,
} from '../../../lib/photobooth/photoOverlays';
import { saveClaimedSession } from '../../../lib/photobooth/claimedSessionsStore';
import {
  getBoothSession,
  unlockBoothSession,
  unlockBoothSessionWithAccount,
  loginUser,
  sendBoothSessionEmail,
  getBoothSessionDownloadAllUrl,
  getCurrentUser,
  BoothSessionDetail,
  BoothSessionLead,
  User as AuthUser,
} from '../../../lib/api';

function getDownloadUrl(url?: string | null): string {
  if (!url) return '#';
  if (url.startsWith('data:')) return url;
  return url.includes('?') ? `${url}&download=1` : `${url}?download=1`;
}

function ClaimPortalContent({ token }: { token: string }) {
  const { language } = useLanguage();

  const [loading, setLoading] = useState(true);
  const [sessionDetail, setSessionDetail] = useState<BoothSessionDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [activeMediaTab, setActiveMediaTab] = useState<'animated' | 'strip' | 'takes' | 'photocard' | 'story'>('strip');
  const [animationFormat, setAnimationFormat] = useState<'video' | 'boomerang' | 'gif'>('video');
  const [filterMode, setFilterMode] = useState<'filtered' | 'original'>('filtered');
  const [storyTemplateId, setStoryTemplateId] = useState<StoryTemplateId>('torn-paper');
  const [storyCustomTag, setStoryCustomTag] = useState('');
  const [storyImageUrl, setStoryImageUrl] = useState<string | null>(null);
  const [storyGenerating, setStoryGenerating] = useState(false);

  // Photocard Art 4R Studio state
  const [photocardTemplateId, setPhotocardTemplateId] = useState<PhotocardTemplateId>('vintage-newspaper');
  const [photocardHeadline, setPhotocardHeadline] = useState('');
  const [photocardImageUrl, setPhotocardImageUrl] = useState<string | null>(null);
  const [photocardGenerating, setPhotocardGenerating] = useState(false);

  // Individual Raw Photo Carousel + Live Overlay Compositor state
  const [activeTakeIndex, setActiveTakeIndex] = useState(0);
  const [activeOverlayId, setActiveOverlayId] = useState<PhotoOverlayId>('none');
  const [overlaidTakeUrl, setOverlaidTakeUrl] = useState<string | null>(null);
  const [overlayGenerating, setOverlayGenerating] = useState(false);

  // Portapic-inspired Utility Cards & Email Delivery Modal state
  const [copiedPrintCode, setCopiedPrintCode] = useState(false);
  const [copiedClaimLink, setCopiedClaimLink] = useState(false);
  const [checkingMedia, setCheckingMedia] = useState(false);
  const [lastCheckedAt, setLastCheckedAt] = useState<number | null>(null);
  const [pendingElapsedSec, setPendingElapsedSec] = useState(0);
  const pollInFlightRef = useRef(false);
  const wasPendingRef = useRef(false);
  const playedClaimVideosRef = useRef<Set<string>>(new Set());
  const trackedInitialViewRef = useRef<string | null>(null);
  const [detailsOpen, setDetailsOpen] = useState(false);
  const [emailModalOpen, setEmailModalOpen] = useState(false);
  const [deliveryEmail, setDeliveryEmail] = useState('');
  const [emailSending, setEmailSending] = useState(false);
  const [emailFeedback, setEmailFeedback] = useState<{ ok: boolean; msg: string } | null>(null);

  const [currentUser, setCurrentUser] = useState<AuthUser | null>(null);
  const [authChecked, setAuthChecked] = useState(false);

  // Two-option claim mode when not logged in: 'account' (Login Only) vs 'guest' (Isi Data Diri)
  const [unlockMode, setUnlockMode] = useState<'account' | 'guest'>('account');
  const [loginEmail, setLoginEmail] = useState('');
  const [loginPassword, setLoginPassword] = useState('');
  const [accountUnlocking, setAccountUnlocking] = useState(false);
  const autoUnlockAttemptedRef = useRef(false);

  // Guest Form State
  const [name, setName] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [gender, setGender] = useState<'Laki-laki' | 'Perempuan'>('Laki-laki');
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);

  // Check authenticated user
  useEffect(() => {
    getCurrentUser()
      .then((u) => {
        if (u) {
          setCurrentUser(u);
          setName((prev) => prev || u.name || '');
          setEmail((prev) => prev || u.email || '');
          if (u.phoneNumber) {
            setPhone((prev) => prev || u.phoneNumber || '');
          }
          if (u.gender === 'FEMALE') {
            setGender('Perempuan');
          } else if (u.gender === 'MALE') {
            setGender('Laki-laki');
          }
          void flushPendingGalleryAnalytics();
        }
      })
      .catch(() => {})
      .finally(() => setAuthChecked(true));
  }, []);

  const triggerAccountUnlock = async () => {
    setFormError(null);
    setAccountUnlocking(true);
    try {
      const updated = await unlockBoothSessionWithAccount(token);
      setSessionDetail((prev) => (prev ? { ...prev, ...updated, event: updated.event ?? prev.event } : updated));
      trackGalleryEvent({
        eventId: updated.event?.id || sessionDetail?.event?.id,
        eventSlug: updated.event?.slug || sessionDetail?.event?.slug,
        action: 'BOOTH_CLAIM_UNLOCK',
        metadata: {
          channel: 'qr_claim',
          source: 'qr_claim',
          unlockMethod: 'account',
          sessionKey: updated.sessionId || sessionDetail?.sessionId,
          shortCode: printCodeFormatted,
          style: updated.metadata?.style || sessionDetail?.metadata?.style,
        },
        dedupeWindowMs: 2000,
      });
      try {
        if (updated.isMediaReady !== false && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) confetti({
          particleCount: 120,
          spread: 80,
          origin: { y: 0.6 },
          colors: ['#233958', '#FFCF36', '#E64B32', '#FFF5DC'],
        });
      } catch {}
    } catch (err: any) {
      setFormError(err?.message || 'Gagal membuka foto dengan akun. Coba lagi.');
    } finally {
      setAccountUnlocking(false);
    }
  };

  // Auto-unlock seamlessly when user is ALREADY logged in (zero form required!)
  useEffect(() => {
    if (!authChecked || loading || !currentUser || !sessionDetail || sessionDetail.isUnlocked) return;
    if (autoUnlockAttemptedRef.current) return;
    autoUnlockAttemptedRef.current = true;
    void triggerAccountUnlock();
  }, [authChecked, loading, currentUser, sessionDetail]);

  const handleInlineAccountLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);
    if (!loginEmail.trim() || !loginPassword) {
      setFormError('Masukkan email dan kata sandi akun PowerPlay kamu.');
      return;
    }
    setSubmitting(true);
    try {
      const auth = await loginUser(loginEmail.trim(), loginPassword);
      setCurrentUser(auth.user);
      autoUnlockAttemptedRef.current = true;
      await triggerAccountUnlock();
    } catch (err: any) {
      setFormError(err?.message || 'Email atau kata sandi salah. Periksa kembali lalu coba lagi.');
    } finally {
      setSubmitting(false);
    }
  };

  // Fetch session details on mount
  useEffect(() => {
    let active = true;
    if (!token) {
      setError('Token klaim tidak ditemukan pada URL.');
      setLoading(false);
      return;
    }

    setLoading(true);
    setError(null);

    getBoothSession(token)
      .then((detail) => {
        if (active) {
          setSessionDetail(detail);
          setLoading(false);
          if (detail?.files) {
            if (detail.files.stripUrl) {
              setActiveMediaTab('strip');
            } else if (detail.files.webmUrl) {
              setAnimationFormat('video');
              setActiveMediaTab('animated');
            } else if (detail.files.gifUrl) {
              setAnimationFormat('gif');
              setActiveMediaTab('animated');
            } else if (detail.files.stripUrl) {
              setActiveMediaTab('strip');
            } else {
              setActiveMediaTab('takes');
            }
          }
        }
      })
      .catch((err) => {
        if (active) {
          setError(err.message || 'Gagal memuat sesi foto. Tautan mungkin salah atau kedaluwarsa.');
          setLoading(false);
        }
      });

    return () => {
      active = false;
    };
  }, [token]);

  const handleUnlockSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError(null);

    // Validation
    if (!name.trim() || name.trim().length < 2) {
      setFormError('Nama lengkap wajib diisi minimal 2 karakter.');
      return;
    }

    const cleanedPhone = phone.replace(/[\s-]/g, '');
    if (!/^(?:\+62|62|0)8[1-9][0-9]{7,11}$/.test(cleanedPhone) && !/^[0-9]{9,15}$/.test(cleanedPhone)) {
      setFormError('Nomor WhatsApp / HP tidak valid. Masukkan format yang benar (misal: 08123456789).');
      return;
    }

    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) {
      setFormError('Alamat email tidak valid.');
      return;
    }

    setSubmitting(true);
    try {
      const updated = await unlockBoothSession(token, {
        name: name.trim(),
        phone: cleanedPhone,
        email: email.trim().toLowerCase(),
        gender,
      });

      setSessionDetail((prev) => (prev ? { ...prev, ...updated, event: updated.event ?? prev.event } : updated));
      trackGalleryEvent({
        eventId: updated.event?.id || sessionDetail?.event?.id,
        eventSlug: updated.event?.slug || sessionDetail?.event?.slug,
        action: 'BOOTH_CLAIM_UNLOCK',
        metadata: {
          channel: 'qr_claim',
          source: 'qr_claim',
          unlockMethod: 'guest_form',
          sessionKey: updated.sessionId || sessionDetail?.sessionId,
          shortCode: printCodeFormatted,
          style: updated.metadata?.style || sessionDetail?.metadata?.style,
        },
        dedupeWindowMs: 2000,
      });

      try {
        if (updated.isMediaReady !== false && !window.matchMedia('(prefers-reduced-motion: reduce)').matches) confetti({
          particleCount: 120,
          spread: 80,
          origin: { y: 0.6 },
          colors: ['#233958', '#FFCF36', '#E64B32', '#FFF5DC'],
        });
      } catch {}
    } catch (err: any) {
      setFormError(err.message || 'Gagal membuka akses foto. Silakan coba kembali.');
    } finally {
      setSubmitting(false);
    }
  };

  const handlePhoneChange = (val: string) => {
    let digits = val.replace(/\D/g, '');
    if (digits.startsWith('62')) {
      digits = '0' + digits.slice(2);
    }
    if (digits.length > 8) {
      digits = digits.replace(/(\d{4})(\d{4})(\d+)/, '$1-$2-$3');
    } else if (digits.length > 4) {
      digits = digits.replace(/(\d{4})(\d+)/, '$1-$2');
    }
    setPhone(digits);
  };

  const handleShareSession = async () => {
    const shareUrl = typeof window !== 'undefined' ? window.location.href : '';
    const shareText = language === 'id'
      ? `Lihat hasil jepretan photobooth seru saya di ${sessionDetail?.event?.title || 'PowerPlay 3.0'}!`
      : `Check out my awesome photobooth shots from ${sessionDetail?.event?.title || 'PowerPlay 3.0'}!`;

    trackGalleryEvent({
      eventId: sessionDetail?.event?.id,
      eventSlug: sessionDetail?.event?.slug,
      mediaId: resolveClaimMediaId('strip'),
      action: 'MEDIA_SHARE',
      metadata: {
        channel: 'qr_claim',
        source: 'qr_claim',
        sessionKey: sessionDetail?.sessionId,
        shortCode: printCodeFormatted,
        style: sessionDetail?.metadata?.style,
      },
    });

    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: sessionDetail?.event?.title || 'PowerPlay Photobooth',
          text: shareText,
          url: shareUrl,
        });
        return;
      } catch {}
    }

    const waUrl = `https://api.whatsapp.com/send?text=${encodeURIComponent(`${shareText}\n${shareUrl}`)}`;
    window.open(waUrl, '_blank', 'noopener,noreferrer');
  };

  // Derived asset selections (safe optional chaining to guarantee hook order on all renders)
  const event = sessionDetail?.event;
  const isUnlocked = Boolean(sessionDetail?.isUnlocked);
  const lead = sessionDetail?.lead;
  const files = sessionDetail?.files;
  const downloadAllUrl = sessionDetail?.downloadAllUrl;
  const hasAnyFiles = Boolean(
    files?.stripUrl ||
    files?.webmUrl ||
    files?.gifUrl ||
    (files?.rawStills && files.rawStills.length > 0) ||
    (files?.rawVideos && files.rawVideos.length > 0)
  );
  const isMediaPending = Boolean(
    sessionDetail &&
    (sessionDetail.uploadStatus === 'PENDING_MEDIA' ||
      sessionDetail.isMediaReady === false ||
      (isUnlocked && !hasAnyFiles))
  );

  const selectBestMediaTab = (detail: BoothSessionDetail) => {
    if (!detail?.files) return;
    if (detail.files.stripUrl) {
      setActiveMediaTab('strip');
    } else if (detail.files.webmUrl) {
      setAnimationFormat('video');
      setActiveMediaTab('animated');
    } else if (detail.files.gifUrl) {
      setAnimationFormat('gif');
      setActiveMediaTab('animated');
    } else {
      setActiveMediaTab('takes');
    }
  };

  const refreshPendingSession = async (manual = false) => {
    if (!token || pollInFlightRef.current) return;
    pollInFlightRef.current = true;
    if (manual) setCheckingMedia(true);
    try {
      const fresh = await getBoothSession(token);
      setLastCheckedAt(Date.now());
      setSessionDetail((prev) => (prev ? { ...prev, ...fresh, event: fresh.event ?? prev.event } : fresh));
      const freshHasFiles = Boolean(
        fresh?.files?.stripUrl ||
        fresh?.files?.webmUrl ||
        fresh?.files?.gifUrl ||
        (fresh?.files?.rawStills && fresh.files.rawStills.length > 0)
      );
      if (fresh.isMediaReady && freshHasFiles) {
        selectBestMediaTab(fresh);
        if (wasPendingRef.current) {
          wasPendingRef.current = false;
          try {
            if (!window.matchMedia('(prefers-reduced-motion: reduce)').matches) {
              confetti({
                particleCount: 110,
                spread: 75,
                origin: { y: 0.6 },
                colors: ['#233958', '#FFCF36', '#E64B32', '#FFF5DC'],
              });
            }
          } catch {}
        }
      }
    } catch {
      // Keep waiting silently; next poll or manual button will retry
    } finally {
      pollInFlightRef.current = false;
      if (manual) setCheckingMedia(false);
    }
  };

  useEffect(() => {
    if (!token || !isMediaPending) return;
    wasPendingRef.current = true;
    const pollTimer = setInterval(() => {
      if (typeof document !== 'undefined' && document.hidden) return;
      void refreshPendingSession(false);
    }, 3000);
    const onVisible = () => {
      if (!document.hidden) void refreshPendingSession(false);
    };
    document.addEventListener('visibilitychange', onVisible);
    return () => {
      clearInterval(pollTimer);
      document.removeEventListener('visibilitychange', onVisible);
    };
  }, [token, isMediaPending]);

  useEffect(() => {
    if (!isMediaPending) {
      setPendingElapsedSec(0);
      return;
    }
    const baseMs = sessionDetail?.registeredAt ? Date.parse(sessionDetail.registeredAt) : Date.now();
    const startMs = Number.isFinite(baseMs) ? baseMs : Date.now();
    const updateElapsed = () => setPendingElapsedSec(Math.max(0, Math.floor((Date.now() - startMs) / 1000)));
    updateElapsed();
    const tick = setInterval(updateElapsed, 1000);
    return () => clearInterval(tick);
  }, [isMediaPending, sessionDetail?.registeredAt]);

  const rawServerProgress = typeof sessionDetail?.uploadProgress === 'number' ? sessionDetail.uploadProgress : 0;
  const uploadStage = sessionDetail?.uploadStage || 'queued';
  const displayUploadProgress = (() => {
    if (!isMediaPending) return 100;
    if (uploadStage === 'failed') return Math.max(8, rawServerProgress);
    if (uploadStage === 'processing') {
      return Math.min(96, Math.max(82, rawServerProgress + Math.min(12, Math.floor(pendingElapsedSec / 4))));
    }
    if (rawServerProgress > 0) return Math.min(82, rawServerProgress);
    // Gentle time-based estimate (typical upload+transcode is 25–45s) when kiosk hasn't sent a byte tick yet
    return Math.min(72, Math.max(8, Math.round(8 + pendingElapsedSec * 1.6)));
  })();

  const hasOriginal = Boolean(
    files?.originalStripUrl ||
    files?.originalWebmUrl ||
    files?.originalGifUrl ||
    (files?.rawStillsFiltered && files.rawStillsFiltered.length > 0)
  );

  const activeStripUrl = (filterMode === 'original' && files?.originalStripUrl) ? files.originalStripUrl : files?.stripUrl;
  const activeWebmUrl = (filterMode === 'original' && files?.originalWebmUrl) ? files.originalWebmUrl : files?.webmUrl;
  const activeBoomerangUrl = (filterMode === 'original' && files?.originalBoomerangUrl)
    ? files.originalBoomerangUrl
    : (files?.boomerangUrl || null);
  const activeGifUrl = (filterMode === 'original' && files?.originalGifUrl) ? files.originalGifUrl : files?.gifUrl;
  const activeRawStills = (filterMode === 'filtered' && files?.rawStillsFiltered && files.rawStillsFiltered.length > 0)
    ? files.rawStillsFiltered
    : (files?.rawStills || []);
  const activeRawVideos = (filterMode === 'filtered' && files?.rawVideosFiltered && files.rawVideosFiltered.length > 0)
    ? files.rawVideosFiltered
    : (files?.rawVideos || []);

  // Persist session in local device claim history whenever loaded or unlocked
  useEffect(() => {
    if (!token || !sessionDetail) return;
    saveClaimedSession({
      token,
      sessionId: sessionDetail.sessionId,
      eventTitle: sessionDetail.event?.title || 'PowerPlay 3.0 Photobooth',
      eventSlug: sessionDetail.event?.slug,
      eventDate: sessionDetail.event?.date || null,
      isUnlocked: Boolean(sessionDetail.isUnlocked),
      stripUrl: sessionDetail.files?.stripUrl || null,
    });
  }, [token, sessionDetail]);

  // Generate Story 9:16 poster lazily only when user accesses the Story tab or switches template
  useEffect(() => {
    if (activeMediaTab === 'story' && activeStripUrl) {
      let cancelled = false;
      setStoryGenerating(true);
      const timer = window.setTimeout(() => {
        let dateText: string | undefined = undefined;
        if (event?.date) {
          try {
            const d = new Date(event.date);
            if (!isNaN(d.getTime())) {
              dateText = d.toLocaleDateString(language === 'id' ? 'id-ID' : 'en-GB', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              });
            }
          } catch {}
        }
        generatePowerPlayStoryPoster({
          templateId: storyTemplateId,
          stripUrl: activeStripUrl,
          rawStills: activeRawStills,
          eventTitle: event?.title,
          eventLocation: event?.location || undefined,
          dateStr: dateText,
          leadName: lead?.name,
          customTag: storyCustomTag.trim() || undefined,
        })
          .then((url) => {
            if (!cancelled) {
              setStoryImageUrl(url);
              setStoryGenerating(false);
            }
          })
          .catch((e) => {
            console.warn('Could not generate story poster:', e);
            if (!cancelled) setStoryGenerating(false);
          });
      }, storyCustomTag ? 220 : 0);
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    }
  }, [activeMediaTab, activeStripUrl, activeRawStills, storyTemplateId, storyCustomTag, event?.title, event?.location, event?.date, lead?.name, language]);

  const handleShareStoryImage = async () => {
    if (!storyImageUrl) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        const res = await fetch(storyImageUrl);
        const blob = await res.blob();
        const file = new File([blob], `powerplay-story-${storyTemplateId}.jpg`, { type: 'image/jpeg' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: `${event?.title || 'PowerPlay 3.0'} · IG Story`,
            text: 'Jepret bareng di PowerPlay 3.0 × CAM.!',
            files: [file],
          });
          if (sessionDetail) {
            trackGalleryEvent({
              eventId: sessionDetail.event?.id,
              eventSlug: sessionDetail.event?.slug,
              mediaId: resolveClaimMediaId('strip'),
              action: 'MEDIA_SHARE',
              metadata: {
                channel: 'qr_claim',
                source: 'qr_claim',
                sessionKey: sessionDetail.sessionId,
                shortCode: printCodeFormatted,
                shareType: 'story_916',
                templateId: storyTemplateId,
              },
            });
          }
          return;
        }
      }
    } catch {}
    handleShareSession();
  };

  // Generate 4R Photocard Art (1200×1800) when Photocard tab is active
  useEffect(() => {
    if (activeMediaTab === 'photocard' && activeStripUrl) {
      let cancelled = false;
      setPhotocardGenerating(true);
      const timer = window.setTimeout(() => {
        let dateText: string | undefined = undefined;
        if (event?.date) {
          try {
            const d = new Date(event.date);
            if (!isNaN(d.getTime())) {
              dateText = d.toLocaleDateString(language === 'id' ? 'id-ID' : 'en-GB', {
                day: 'numeric',
                month: 'long',
                year: 'numeric',
              });
            }
          } catch {}
        }
        generatePowerPlayPhotocard({
          templateId: photocardTemplateId,
          stripUrl: activeStripUrl,
          rawStills: activeRawStills,
          eventTitle: event?.title,
          dateStr: dateText,
          customHeadline: photocardHeadline.trim() || undefined,
        })
          .then((url) => {
            if (!cancelled) {
              setPhotocardImageUrl(url);
              setPhotocardGenerating(false);
            }
          })
          .catch((e) => {
            console.warn('Could not generate photocard art:', e);
            if (!cancelled) setPhotocardGenerating(false);
          });
      }, photocardHeadline ? 220 : 0);
      return () => {
        cancelled = true;
        window.clearTimeout(timer);
      };
    }
  }, [activeMediaTab, activeStripUrl, activeRawStills, photocardTemplateId, photocardHeadline, event?.title, event?.date, language]);

  // Composite live decorative overlay onto selected individual raw photo in Satuan tab
  useEffect(() => {
    if (activeMediaTab !== 'takes' || activeRawStills.length === 0) return;
    const safeIdx = Math.min(activeTakeIndex, activeRawStills.length - 1);
    const currentPhoto = activeRawStills[safeIdx];
    if (!currentPhoto) return;

    if (activeOverlayId === 'none') {
      setOverlaidTakeUrl(currentPhoto);
      setOverlayGenerating(false);
      return;
    }

    let cancelled = false;
    setOverlayGenerating(true);
    renderPhotoWithOverlay(currentPhoto, activeOverlayId)
      .then((url) => {
        if (!cancelled) {
          setOverlaidTakeUrl(url);
          setOverlayGenerating(false);
        }
      })
      .catch(() => {
        if (!cancelled) {
          setOverlaidTakeUrl(currentPhoto);
          setOverlayGenerating(false);
        }
      });

    return () => {
      cancelled = true;
    };
  }, [activeMediaTab, activeRawStills, activeTakeIndex, activeOverlayId]);

  const handleSharePhotocard = async () => {
    if (!photocardImageUrl) return;
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        const res = await fetch(photocardImageUrl);
        const blob = await res.blob();
        const file = new File([blob], `powerplay-photocard-${photocardTemplateId}.jpg`, { type: 'image/jpeg' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            title: `${event?.title || 'PowerPlay 3.0'} · Photocard 4R`,
            text: 'Photocard koleksi dari PowerPlay 3.0 × CAM.!',
            files: [file],
          });
          if (sessionDetail) {
            trackGalleryEvent({
              eventId: sessionDetail.event?.id,
              eventSlug: sessionDetail.event?.slug,
              mediaId: resolveClaimMediaId('strip'),
              action: 'MEDIA_SHARE',
              metadata: {
                channel: 'qr_claim',
                source: 'qr_claim',
                sessionKey: sessionDetail.sessionId,
                shortCode: printCodeFormatted,
                shareType: 'photocard_4r',
                templateId: photocardTemplateId,
              },
            });
          }
          return;
        }
      }
    } catch {}
    handleShareSession();
  };

  const printCodeRaw = (token || '').replace(/[^a-zA-Z0-9]/g, '').slice(0, 8).toUpperCase() || 'PP30LIVE';
  const printCodeFormatted = `PP-${printCodeRaw}`;

  const resolveClaimMediaId = (hint?: string): number | null => {
    const map = sessionDetail?.assetMediaIds;
    if (!map) return null;
    if (hint && typeof map[hint] === 'number') return map[hint];
    if (hint && (hint.startsWith('http://') || hint.startsWith('https://') || hint.startsWith('/'))) {
      const clean = hint.split('?')[0];
      const base = decodeURIComponent(clean.split('/').pop() || '');
      if (base) {
        if (typeof map[`raw:${base}`] === 'number') return map[`raw:${base}`];
        if (typeof map[`rawVideo:${base}`] === 'number') return map[`rawVideo:${base}`];
      }
    }
    if (typeof map.strip === 'number') return map.strip;
    const first = Object.values(map)[0];
    return typeof first === 'number' ? first : null;
  };

  useEffect(() => {
    if (!sessionDetail?.sessionId) return;
    if (trackedInitialViewRef.current === sessionDetail.sessionId) return;
    trackedInitialViewRef.current = sessionDetail.sessionId;
    trackGalleryEvent({
      eventId: sessionDetail.event?.id,
      eventSlug: sessionDetail.event?.slug,
      mediaId: resolveClaimMediaId('strip'),
      action: 'GALLERY_VIEW',
      metadata: {
        channel: 'qr_claim',
        source: 'qr_claim',
        sessionKey: sessionDetail.sessionId,
        shortCode: printCodeFormatted,
        style: sessionDetail.metadata?.style,
        isUnlocked: Boolean(sessionDetail.isUnlocked),
      },
      dedupeWindowMs: 4000,
    });
  }, [sessionDetail?.sessionId]);

  const trackClaimTabView = (nextTab: 'animated' | 'strip' | 'takes' | 'photocard' | 'story') => {
    setActiveMediaTab(nextTab);
    if (!sessionDetail) return;
    const hint = nextTab === 'animated' ? 'video' : nextTab === 'takes' ? files?.rawStills?.[0] : 'strip';
    trackGalleryEvent({
      eventId: sessionDetail.event?.id,
      eventSlug: sessionDetail.event?.slug,
      mediaId: resolveClaimMediaId(hint),
      action: 'MEDIA_VIEW',
      metadata: {
        channel: 'qr_claim',
        source: 'qr_claim',
        sessionKey: sessionDetail.sessionId,
        shortCode: printCodeFormatted,
        style: sessionDetail.metadata?.style,
        studioTab: nextTab,
      },
      dedupeWindowMs: 800,
    });
  };

  const trackClaimDownload = (assetKind: string, mediaHint?: string) => {
    if (!sessionDetail) return;
    const isZip = assetKind === 'zip_all';
    trackGalleryEvent({
      eventId: sessionDetail.event?.id,
      eventSlug: sessionDetail.event?.slug,
      mediaId: isZip ? resolveClaimMediaId('strip') : resolveClaimMediaId(mediaHint),
      action: isZip ? 'MEDIA_ZIP_DOWNLOAD' : 'MEDIA_DOWNLOAD',
      metadata: {
        channel: 'qr_claim',
        source: 'qr_claim',
        sessionKey: sessionDetail.sessionId,
        shortCode: printCodeFormatted,
        style: sessionDetail.metadata?.style,
        assetKind,
      },
    });
  };

  const trackClaimVideoPlay = (assetKind: string, srcUrl?: string | null) => {
    if (!sessionDetail || !srcUrl) return;
    const playKey = `${sessionDetail.sessionId}:${assetKind}:${srcUrl}`;
    if (playedClaimVideosRef.current.has(playKey)) return;
    playedClaimVideosRef.current.add(playKey);
    const hint = assetKind === 'boomerang' ? 'boomerang' : assetKind === 'video_strip' ? 'video' : srcUrl;
    trackGalleryEvent({
      eventId: sessionDetail.event?.id,
      eventSlug: sessionDetail.event?.slug,
      mediaId: resolveClaimMediaId(hint),
      action: 'MEDIA_VIDEO_PLAY',
      metadata: {
        channel: 'qr_claim',
        source: 'qr_claim',
        sessionKey: sessionDetail.sessionId,
        shortCode: printCodeFormatted,
        style: sessionDetail.metadata?.style,
        assetKind,
      },
      dedupeWindowMs: 2500,
    });
  };

  const trackClaimEdit = (tool: string, value: string) => {
    if (!sessionDetail) return;
    trackGalleryEvent({
      eventId: sessionDetail.event?.id,
      eventSlug: sessionDetail.event?.slug,
      mediaId: resolveClaimMediaId('strip'),
      action: 'BOOTH_STUDIO_EDIT',
      metadata: {
        channel: 'qr_claim',
        source: 'qr_claim',
        sessionKey: sessionDetail.sessionId,
        shortCode: printCodeFormatted,
        style: sessionDetail.metadata?.style,
        tool,
        value,
      },
      dedupeWindowMs: 400,
    });
  };

  const handleCopyPrintCode = async () => {
    try {
      await navigator.clipboard.writeText(printCodeFormatted);
      setCopiedPrintCode(true);
      if (sessionDetail) {
        trackGalleryEvent({
          eventId: sessionDetail.event?.id,
          eventSlug: sessionDetail.event?.slug,
          mediaId: resolveClaimMediaId('strip'),
          action: 'MEDIA_COPY_LINK',
          metadata: {
            channel: 'qr_claim',
            source: 'qr_claim',
            sessionKey: sessionDetail.sessionId,
            shortCode: printCodeFormatted,
            copyTarget: 'reprint_code',
          },
        });
      }
      setTimeout(() => setCopiedPrintCode(false), 2200);
    } catch {}
  };

  const handleSendEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!deliveryEmail.trim()) return;
    setEmailSending(true);
    setEmailFeedback(null);
    try {
      const res = await sendBoothSessionEmail(token, deliveryEmail.trim());
      setEmailFeedback({ ok: true, msg: res.message || `Tautan berhasil dikirim ke ${deliveryEmail.trim()}.` });
      if (sessionDetail) {
        trackGalleryEvent({
          eventId: sessionDetail.event?.id,
          eventSlug: sessionDetail.event?.slug,
          mediaId: resolveClaimMediaId('strip'),
          action: 'MEDIA_EMAIL_SEND',
          metadata: {
            channel: 'qr_claim',
            source: 'qr_claim',
            sessionKey: sessionDetail.sessionId,
            shortCode: printCodeFormatted,
          },
        });
      }
    } catch (err: any) {
      setEmailFeedback({ ok: false, msg: err?.message || 'Gagal mengirim tautan ke email.' });
    } finally {
      setEmailSending(false);
    }
  };

  if (loading) {
    return (
      <StudioLoader
        variant="fullscreen"
        label={language === 'id' ? 'Memuat galeri foto Anda…' : 'Loading your photo gallery…'}
        caption={language === 'id' ? 'Menghubungkan ke sesi photobooth' : 'Connecting to your photobooth session'}
      />
    );
  }

  if (error || !sessionDetail) {
    const isNetworkErr = Boolean(error && /failed to fetch|networkerror|network request failed/i.test(error));
    const displayError = isNetworkErr
      ? (language === 'id'
          ? 'Gagal terhubung ke server galeri. Pastikan server API aktif lalu klik "Muat Ulang".'
          : 'Could not reach the gallery server. Please ensure the API server is running and click "Retry".')
      : (error || (language === 'id'
          ? 'Sesi foto tidak ditemukan atau sudah melewati batas waktu retensi penyimpanan.'
          : 'Photo session not found or storage retention period has expired.'));

    return (
      <div className="pp-claim min-h-screen bg-[#FAF7F0] text-[#2B2B2B] flex flex-col">
        <header className="studio-nav event-header">
          <div className="studio-nav-inner">
            <PowerPlayBrandLogo
              href="/"
              badge="KLAIM FOTO"
              subtitle={language === 'id' ? 'Galeri Sesi Photobooth' : 'Photobooth Session Vault'}
            />
            <div className="flex flex-wrap items-center gap-2">
              <Link
                href="/c"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#2B2B2B]/12 bg-white hover:bg-[#FAF7F0] text-[#2B2B2B] text-xs font-semibold transition-colors"
              >
                <QrCode className="w-3.5 h-3.5 text-[#D12730] shrink-0" />
                <span>{language === 'id' ? 'Kode Lain' : 'Another Code'}</span>
              </Link>
              <Link
                href="/events"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#2B2B2B]/12 bg-white hover:bg-[#FAF7F0] text-[#2B2B2B] text-xs font-semibold transition-colors"
              >
                <Layers className="w-3.5 h-3.5 text-[#425D9A] shrink-0" />
                <span>{language === 'id' ? 'Galeri Acara' : 'Events'}</span>
              </Link>
              <LanguageSwitcher />
            </div>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center p-4 sm:p-6">
          <div className="max-w-md w-full bg-white rounded-3xl border border-[#2B2B2B]/10 shadow-[0_18px_40px_-20px_rgba(24,34,52,0.14)] overflow-hidden text-center">
            <div className="pp-palette-bar" aria-hidden="true" />
            <div className="p-7 sm:p-8">
              <div className="w-14 h-14 rounded-2xl bg-red-50 text-[#D12730] flex items-center justify-center mx-auto mb-4">
                <AlertCircle className="w-7 h-7" />
              </div>
              <h2 className="font-display text-xl font-extrabold text-[#1E2D4D]">
                {language === 'id' ? 'Tautan Tidak Dapat Dibuka' : 'Link Could Not Be Opened'}
              </h2>
              <p className="text-sm text-[#5C6573] mt-2.5 leading-relaxed">
                {displayError}
              </p>
              <div className="mt-6 flex flex-col sm:flex-row items-center justify-center gap-2.5">
                <button
                  type="button"
                  onClick={() => window.location.reload()}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#425D9A] hover:bg-[#354C82] text-white text-sm font-semibold transition-colors cursor-pointer shadow-xs"
                >
                  <RefreshCw className="w-4 h-4" />
                  <span>{language === 'id' ? 'Muat Ulang' : 'Retry'}</span>
                </button>
                <Link
                  href="/c"
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-5 py-2.5 rounded-xl border border-[#2B2B2B]/14 bg-white hover:bg-[#FAF7F0] text-[#2B2B2B] text-sm font-semibold transition-colors"
                >
                  <QrCode className="w-4 h-4 text-[#D12730]" />
                  <span>{language === 'id' ? 'Klaim Kode Lain' : 'Try Another Code'}</span>
                </Link>
              </div>
            </div>
          </div>
        </main>
      </div>
    );
  }

  return (
    <div data-unlocked={isUnlocked} className="pp-claim min-h-screen bg-[#FAF7F0] text-[#2B2B2B] flex flex-col">
      {/* Clean Frosted Claim Header */}
      <header className="studio-nav event-header">
        <div className="studio-nav-inner">
          <PowerPlayBrandLogo
            href="/"
            badge="KLAIM FOTO"
            subtitle={language === 'id' ? 'Galeri Sesi Photobooth' : 'Photobooth Session Vault'}
          />

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            <Link
              href="/c"
              className="inline-flex items-center gap-1.5 px-2.5 sm:px-3 py-2 rounded-xl border border-[#2B2B2B]/12 bg-white hover:bg-[#FAF7F0] text-[#2B2B2B] text-xs font-semibold transition-colors"
              title={language === 'id' ? 'Masukkan kode klaim sesi lain' : 'Enter another claim code'}
            >
              <QrCode className="w-3.5 h-3.5 text-[#D12730] shrink-0" />
              <span className="hidden md:inline">{language === 'id' ? 'Klaim Kode' : 'Claim Code'}</span>
            </Link>

            <Link
              href={event ? `/events/${event.slug}` : '/events'}
              className="hidden md:inline-flex items-center gap-1.5 px-3 py-2 rounded-xl border border-[#2B2B2B]/12 bg-white hover:bg-[#FAF7F0] text-[#2B2B2B] text-xs font-semibold transition-colors"
              title={language === 'id' ? 'Lihat seluruh galeri acara' : 'Browse event gallery'}
            >
              <Layers className="w-3.5 h-3.5 text-[#425D9A] shrink-0" />
              <span className="truncate max-w-[160px]">
                {event ? event.title : (language === 'id' ? 'Galeri Acara' : 'Events')}
              </span>
            </Link>

            {currentUser ? (
              <Link
                href="/profile"
                className="inline-flex items-center gap-1.5 px-3 py-2 rounded-xl bg-[#425D9A] hover:bg-[#354C82] text-white text-xs font-semibold transition-colors"
                title={language === 'id' ? 'Buka Profil & Riwayat Klaim' : 'Open Profile & Claim History'}
              >
                <User className="w-3.5 h-3.5 shrink-0" />
                <span className="truncate max-w-[100px]">{currentUser.name.split(' ')[0]}</span>
              </Link>
            ) : (
              <div className="inline-flex items-center gap-1.5">
                <Link
                  href={`/login?redirect=${encodeURIComponent(`/c/${token}`)}`}
                  className="inline-flex items-center gap-1 px-3 py-2 rounded-xl border border-[#2B2B2B]/12 bg-white hover:bg-[#FAF7F0] text-[#2B2B2B] text-xs font-semibold transition-colors"
                >
                  <LogIn className="w-3.5 h-3.5 shrink-0" />
                  <span>{language === 'id' ? 'Masuk' : 'Sign In'}</span>
                </Link>
              </div>
            )}

            <LanguageSwitcher />
          </div>
        </div>
      </header>

      {/* Main Content */}
      <main className="flex-1 max-w-4xl w-full mx-auto px-4 sm:px-6 py-7 sm:py-9 space-y-6">
        <aside className="bg-white rounded-2xl border border-[#2B2B2B]/10 p-4 sm:p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
          <div className="space-y-0.5">
            <strong className="font-display text-sm sm:text-base font-bold text-[#1E2D4D] block">
              {language === 'id' ? 'Kenangan lo, tinggal simpan.' : 'Your memories, ready to keep.'}
            </strong>
            <p className="text-xs text-[#5C6573] leading-relaxed">
              {language === 'id'
                ? '1. Lengkapi rincian pengambilan · 2. Pilih strip, foto, video, atau IG Story 9:16 · 3. Simpan ke ponsel Anda.'
                : '1. Complete retrieval details · 2. Choose strip, photos, clips, or 9:16 Story · 3. Save to your phone.'}
            </p>
          </div>
          <Link href="/help#claim" className="text-xs font-semibold text-[#425D9A] hover:text-[#D12730] whitespace-nowrap shrink-0">
            {language === 'id' ? 'Panduan pengambilan →' : 'Retrieval guide →'}
          </Link>
        </aside>

        {/* Master Unlocked Photobooth Vault */}
        {isUnlocked && (
          <section className="bg-white rounded-3xl border border-[#2B2B2B]/10 shadow-[0_18px_40px_-22px_rgba(24,34,52,0.14)] overflow-hidden">
            <div className="pp-palette-bar" aria-hidden="true" />

            {/* Royal Indigo-Purple Header Banner */}
            <div className="bg-gradient-to-br from-[#1E2D4D] via-[#344C82] to-[#5B2C6F] text-white p-6 sm:p-8 flex flex-col md:flex-row items-center justify-between gap-6 relative overflow-hidden">
              <img
                src="/event/confetti-1.png"
                alt=""
                aria-hidden="true"
                className="pointer-events-none select-none absolute top-3 right-6 w-14 opacity-25"
              />
              <div className="flex flex-col sm:flex-row items-center gap-4 text-center sm:text-left relative z-10">
                {event?.coverUrl ? (
                  <img
                    src={event.coverUrl}
                    alt={event.title}
                    className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl object-cover border border-white/25 shadow-md shrink-0"
                  />
                ) : (
                  <div className="w-16 h-16 sm:w-20 sm:h-20 rounded-2xl bg-white/12 border border-white/20 flex items-center justify-center shrink-0">
                    <Camera className="w-8 h-8 text-[#FFD100]" />
                  </div>
                )}

                <div>
                  <div className="flex flex-wrap items-center justify-center sm:justify-start gap-2 mb-1.5">
                    <span className="inline-block px-2.5 py-0.5 rounded-full text-[10px] font-bold bg-[#FFD100] text-[#1E2D4D] uppercase tracking-wider">
                      PowerPlay 3.0
                    </span>
                    {isMediaPending ? (
                      <span className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-[#FFD100]/25 border border-[#FFD100]/55 text-white text-[11px] font-semibold">
                        <RefreshCw className="w-3 h-3 text-[#FFD100] animate-spin" />
                        <span>{language === 'id' ? `Sedang diunggah · ${displayUploadProgress}%` : `Uploading · ${displayUploadProgress}%`}</span>
                      </span>
                    ) : (
                      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full bg-[#3EC600]/20 border border-[#3EC600]/40 text-white text-[11px] font-semibold">
                        <CheckCircle2 className="w-3 h-3 text-[#3EC600]" />
                        <span>{language === 'id' ? 'Foto siap disimpan' : 'Ready to download'}</span>
                      </span>
                    )}
                  </div>

                  <h1 className="font-display text-2xl sm:text-3xl font-extrabold text-white tracking-tight">
                    {isUnlocked && lead?.name ? `Halo, ${lead.name}!` : (event?.title || 'Event Photo Session')}
                  </h1>

                  <p className="text-xs text-white/80 mt-1 flex flex-wrap items-center justify-center sm:justify-start gap-2">
                    <span>{event?.title}</span>
                    {event?.date ? (
                      <span>
                        • {(() => {
                          try {
                            const d = new Date(event.date);
                            return !isNaN(d.getTime())
                              ? d.toLocaleDateString(language === 'id' ? 'id-ID' : 'en-GB', { day: 'numeric', month: 'long', year: 'numeric' })
                              : '';
                          } catch {
                            return '';
                          }
                        })()}
                      </span>
                    ) : null}
                    {event?.location ? <span>• {event.location}</span> : null}
                  </p>
                </div>
              </div>

              <div className="w-full md:w-auto flex flex-col sm:flex-row items-center gap-2.5 shrink-0 relative z-10">
                <button
                  type="button"
                  onClick={handleShareSession}
                  className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border border-white/25 bg-white/10 hover:bg-white/20 text-white text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                  title="Bagikan ke WhatsApp atau Media Sosial"
                >
                  <Share2 className="w-4 h-4 text-[#FFD100]" />
                  <span>{language === 'id' ? 'Bagikan' : 'Share'}</span>
                </button>

                {isUnlocked && downloadAllUrl ? (
                  <a
                    href={downloadAllUrl}
                    download
                    onClick={() => trackClaimDownload('zip_all')}
                    className="w-full sm:w-auto inline-flex items-center justify-center gap-2 px-5 py-2.5 rounded-xl bg-[#FFD100] hover:bg-[#F2C600] text-[#1E2D4D] text-xs sm:text-sm font-bold shadow-xs transition-colors"
                  >
                    <FileArchive className="w-4 h-4" />
                    <span>{language === 'id' ? 'Unduh Semua (ZIP)' : 'Download All (ZIP)'}</span>
                  </a>
                ) : null}
              </div>
            </div>

            {/* Media Tabs & Controls */}
            <div className="p-5 sm:p-7 bg-white space-y-6">
              {isMediaPending ? (
                <div className="w-full rounded-2xl bg-[#FAF7F0] border border-[#2B2B2B]/12 p-6 sm:p-9 text-center flex flex-col items-center space-y-5">
                  <div className={`w-16 h-16 rounded-2xl flex items-center justify-center border ${
                    uploadStage === 'failed'
                      ? 'bg-red-50 border-red-200 text-[#D12730]'
                      : 'bg-[#425D9A]/10 border-[#425D9A]/25 text-[#425D9A]'
                  }`}>
                    {uploadStage === 'failed' ? (
                      <AlertCircle className="w-8 h-8" />
                    ) : (
                      <UploadCloud className="w-8 h-8 animate-bounce" />
                    )}
                  </div>

                  <div className="space-y-1.5 max-w-md">
                    <h2 className="font-display text-xl sm:text-2xl font-extrabold text-[#1E2D4D]">
                      {uploadStage === 'failed'
                        ? (language === 'id' ? 'Unggahan dari bilik sempat terhenti' : 'Booth upload was interrupted')
                        : uploadStage === 'processing'
                        ? (language === 'id' ? 'Sedang memproses foto & video…' : 'Processing your photos & video…')
                        : (language === 'id' ? 'Foto Anda sedang diunggah…' : 'Your photos are being uploaded…')}
                    </h2>
                    <p className="text-xs sm:text-sm text-[#5C6573] leading-relaxed">
                      {uploadStage === 'failed'
                        ? (language === 'id'
                            ? 'Koneksi internet di bilik photobooth sempat terputus. Sistem sedang mencoba mengunggah ulang otomatis — foto Anda tetap aman tersimpan di bilik.'
                            : 'The photobooth connection briefly dropped. The kiosk is retrying automatically — your photos are safely saved at the booth.')
                        : (language === 'id'
                            ? 'Tenang, foto Anda sudah tersimpan aman di bilik photobooth. Biasanya butuh ±20–45 detik untuk mengirim strip HD & video animasi. Halaman ini akan otomatis muncul begitu selesai — tidak perlu scan QR ulang.'
                            : 'Your photos are safely saved at the photobooth. Uploading HD strips & live videos usually takes 20–45 seconds. This page updates automatically once ready — no need to re-scan.')}
                    </p>
                    {uploadStage === 'failed' && sessionDetail?.uploadError && (
                      <p className="text-[11px] font-mono text-red-700 bg-red-50 border border-red-200 rounded-lg px-3 py-1.5 mt-2">
                        {sessionDetail.uploadError}
                      </p>
                    )}
                  </div>

                  {/* Progress Bar */}
                  <div className="w-full max-w-md space-y-2 text-left">
                    <div className="flex items-center justify-between text-xs font-bold text-[#1E2D4D]">
                      <span className="inline-flex items-center gap-1.5">
                        <RefreshCw className={`w-3.5 h-3.5 ${uploadStage === 'failed' ? 'text-[#D12730]' : 'text-[#425D9A] animate-spin'}`} />
                        <span>
                          {uploadStage === 'failed'
                            ? (language === 'id' ? 'Menunggu unggah ulang otomatis' : 'Waiting for automatic retry')
                            : uploadStage === 'processing'
                            ? (language === 'id' ? 'Tahap 2/2 · Konversi video iOS & Boomerang' : 'Step 2/2 · Converting iOS MP4 & Boomerang')
                            : rawServerProgress > 0
                            ? (language === 'id' ? 'Tahap 1/2 · Mengirim berkas dari bilik' : 'Step 1/2 · Sending files from booth')
                            : (language === 'id' ? 'Menghubungkan ke antrean bilik…' : 'Connecting to booth upload queue…')}
                        </span>
                      </span>
                      <span className="font-mono font-black text-[#425D9A]">{displayUploadProgress}%</span>
                    </div>
                    <div className="w-full h-3 rounded-full bg-[#1E2D4D]/10 overflow-hidden p-0.5">
                      <div
                        className={`h-full rounded-full transition-all duration-500 ${
                          uploadStage === 'failed'
                            ? 'bg-gradient-to-r from-[#D12730] to-[#E85B28]'
                            : 'bg-gradient-to-r from-[#425D9A] via-[#84254f] to-[#FFD100]'
                        } ${uploadStage === 'processing' || (rawServerProgress === 0 && uploadStage !== 'failed') ? 'animate-pulse' : ''}`}
                        style={{ width: `${Math.max(8, Math.min(100, displayUploadProgress))}%` }}
                      />
                    </div>
                    <div className="flex items-center justify-between text-[11px] text-[#5C6573]">
                      <span>
                        {language === 'id'
                          ? `Mengecek otomatis tiap 3 detik · ${pendingElapsedSec}d berlalu`
                          : `Auto-checking every 3s · ${pendingElapsedSec}s elapsed`}
                      </span>
                      {lastCheckedAt && (
                        <span className="font-mono text-[10px]">
                          {new Date(lastCheckedAt).toLocaleTimeString(language === 'id' ? 'id-ID' : 'en-GB', { hour: '2-digit', minute: '2-digit', second: '2-digit' })}
                        </span>
                      )}
                    </div>
                  </div>

                  <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                    <button
                      type="button"
                      onClick={() => void refreshPendingSession(true)}
                      disabled={checkingMedia}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#425D9A] hover:bg-[#354C82] text-white text-xs sm:text-sm font-semibold transition-colors shadow-xs disabled:opacity-60 cursor-pointer"
                    >
                      <RefreshCw className={`w-4 h-4 ${checkingMedia ? 'animate-spin' : ''}`} />
                      <span>{checkingMedia ? (language === 'id' ? 'Mengecek…' : 'Checking…') : (language === 'id' ? 'Cek Sekarang' : 'Check Now')}</span>
                    </button>
                    <button
                      type="button"
                      onClick={async () => {
                        try {
                          await navigator.clipboard.writeText(window.location.href);
                          setCopiedClaimLink(true);
                          setTimeout(() => setCopiedClaimLink(false), 2200);
                        } catch {
                          void handleShareSession();
                        }
                      }}
                      className="inline-flex items-center gap-1.5 px-4 py-2.5 rounded-xl border border-[#2B2B2B]/14 bg-white hover:bg-[#FAF7F0] text-[#1E2D4D] text-xs sm:text-sm font-semibold transition-colors cursor-pointer"
                    >
                      {copiedClaimLink ? <Check className="w-4 h-4 text-emerald-600" /> : <Copy className="w-4 h-4 text-[#D12730]" />}
                      <span>{copiedClaimLink ? (language === 'id' ? 'Tautan Tersalin!' : 'Link Copied!') : (language === 'id' ? 'Simpan Tautan Ini' : 'Save This Link')}</span>
                    </button>
                  </div>
                </div>
              ) : (
                <>
              <div className="flex flex-col gap-3.5 pb-5 border-b border-[#2B2B2B]/8">
                <div className="claim-media-tabs">
                  {(files?.gifUrl || files?.webmUrl) && (
                    <button
                      type="button"
                      onClick={() => trackClaimTabView('animated')}
                      className={`gap-2 transition-colors cursor-pointer ${
                        activeMediaTab === 'animated'
                          ? 'bg-[#425D9A] text-white shadow-xs'
                          : 'text-[#5C6573] hover:text-[#1E2D4D] hover:bg-white/70'
                      }`}
                    >
                      <Film className="w-4 h-4" />
                      <span>Video</span>
                    </button>
                  )}

                  {files?.stripUrl && (
                    <button
                      type="button"
                      onClick={() => trackClaimTabView('strip')}
                      className={`gap-2 transition-colors cursor-pointer ${
                        activeMediaTab === 'strip'
                          ? 'bg-[#425D9A] text-white shadow-xs'
                          : 'text-[#5C6573] hover:text-[#1E2D4D] hover:bg-white/70'
                      }`}
                    >
                      <ImageIcon className="w-4 h-4" />
                      <span>{language === 'id' ? 'Photostrip' : 'Photo Strip'}</span>
                    </button>
                  )}

                  {((files?.rawStills && files.rawStills.length > 0) || (files?.rawVideos && files.rawVideos.length > 0)) && (
                    <button
                      type="button"
                      onClick={() => trackClaimTabView('takes')}
                      className={`gap-2 transition-colors cursor-pointer ${
                        activeMediaTab === 'takes'
                          ? 'bg-[#425D9A] text-white shadow-xs'
                          : 'text-[#5C6573] hover:text-[#1E2D4D] hover:bg-white/70'
                      }`}
                    >
                      <Camera className="w-4 h-4" />
                      <span>
                        {language === 'id' ? 'Satuan' : 'Photos'} ({(files.rawStills?.length || 0) + (files.rawVideos?.length || 0)})
                      </span>
                    </button>
                  )}

                  {files?.stripUrl && (
                    <button
                      type="button"
                      onClick={() => trackClaimTabView('photocard')}
                      className={`gap-2 transition-colors cursor-pointer ${
                        activeMediaTab === 'photocard'
                          ? 'bg-[#5B2C6F] text-white shadow-xs'
                          : 'text-[#5C6573] hover:text-[#1E2D4D] hover:bg-white/70'
                      }`}
                    >
                      <LayoutGrid className="w-4 h-4" />
                      <span>Photocard 4R</span>
                    </button>
                  )}

                  {files?.stripUrl && (
                    <button
                      type="button"
                      onClick={() => trackClaimTabView('story')}
                      className={`gap-2 transition-colors cursor-pointer ${
                        activeMediaTab === 'story'
                          ? 'bg-[#D12730] text-white shadow-xs'
                          : 'text-[#5C6573] hover:text-[#1E2D4D] hover:bg-white/70'
                      }`}
                    >
                      <Smartphone className="w-4 h-4" />
                      <span>Story 9:16</span>
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-3">
                  {hasOriginal ? (
                    <div className="inline-flex items-center gap-1 p-1 bg-[#FAF7F0] rounded-xl border border-[#2B2B2B]/10">
                      <button
                        type="button"
                        onClick={() => {
                          setFilterMode('filtered');
                          trackClaimEdit('filter_toggle', 'filtered');
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          filterMode === 'filtered'
                            ? 'bg-[#1E2D4D] text-white'
                            : 'text-[#5C6573] hover:text-[#1E2D4D]'
                        }`}
                      >
                        <Sparkles className="w-3.5 h-3.5" />
                        <span>{language === 'id' ? 'Dengan Filter' : 'Filtered'}</span>
                      </button>
                      <button
                        type="button"
                        onClick={() => {
                          setFilterMode('original');
                          trackClaimEdit('filter_toggle', 'original');
                        }}
                        className={`inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          filterMode === 'original'
                            ? 'bg-[#1E2D4D] text-white'
                            : 'text-[#5C6573] hover:text-[#1E2D4D]'
                        }`}
                      >
                        <Camera className="w-3.5 h-3.5" />
                        <span>{language === 'id' ? 'Original' : 'Original'}</span>
                      </button>
                    </div>
                  ) : <div />}

                  <div className="flex flex-wrap items-center gap-2">
                    {activeMediaTab === 'animated' && animationFormat === 'boomerang' && activeBoomerangUrl ? (
                      <a
                        href={getDownloadUrl(activeBoomerangUrl)}
                        download={`cam-boomerang-${filterMode}.mp4`}
                        onClick={() => trackClaimDownload('boomerang', 'boomerang')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D12730] hover:bg-[#B81F28] text-white text-xs font-semibold transition-colors shadow-xs"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{language === 'id' ? `Unduh Boomerang MP4 (${filterMode === 'original' ? 'Original' : 'Filter'})` : `Download Boomerang MP4 (${filterMode})`}</span>
                      </a>
                    ) : activeMediaTab === 'animated' && activeWebmUrl ? (
                      <a
                        href={getDownloadUrl(activeWebmUrl)}
                        download={`cam-video-strip-${filterMode}.mp4`}
                        onClick={() => trackClaimDownload('video_strip', 'video')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D12730] hover:bg-[#B81F28] text-white text-xs font-semibold transition-colors shadow-xs"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{language === 'id' ? `Unduh Video MP4 (${filterMode === 'original' ? 'Original' : 'Filter'})` : `Download Video MP4 (${filterMode})`}</span>
                      </a>
                    ) : null}
                    {activeMediaTab === 'animated' && animationFormat !== 'boomerang' && activeBoomerangUrl && (
                      <a
                        href={getDownloadUrl(activeBoomerangUrl)}
                        download={`cam-boomerang-${filterMode}.mp4`}
                        onClick={() => trackClaimDownload('boomerang', 'boomerang')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#2B2B2B]/14 bg-white hover:bg-[#FAF7F0] text-[#2B2B2B] text-xs font-semibold transition-colors"
                      >
                        <Download className="w-3.5 h-3.5 text-[#D12730]" />
                        <span>{language === 'id' ? 'Unduh Boomerang' : 'Download Boomerang'}</span>
                      </a>
                    )}
                    {activeMediaTab === 'animated' && activeGifUrl && (
                      <a
                        href={getDownloadUrl(activeGifUrl)}
                        download={`cam-animated-strip-${filterMode}.gif`}
                        onClick={() => trackClaimDownload('gif', 'gif')}
                        className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-[#2B2B2B]/14 bg-white hover:bg-[#FAF7F0] text-[#2B2B2B] text-xs font-semibold transition-colors"
                      >
                        <Download className="w-3.5 h-3.5 text-[#425D9A]" />
                        <span>{language === 'id' ? 'Unduh GIF' : 'Download GIF'}</span>
                      </a>
                    )}
                    {activeMediaTab === 'strip' && activeStripUrl && (
                      <a
                        href={getDownloadUrl(activeStripUrl)}
                        download={`cam-photo-strip-${filterMode}.png`}
                        onClick={() => trackClaimDownload('strip_png', 'strip')}
                        className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-[#D12730] hover:bg-[#B81F28] text-white text-xs font-semibold transition-colors shadow-xs"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{language === 'id' ? `Unduh Foto Strip (${filterMode === 'original' ? 'Original' : 'Filter'})` : `Download Strip (${filterMode})`}</span>
                      </a>
                    )}
                  </div>
                </div>
              </div>

              {/* Tab 1: Animated Strip */}
              {activeMediaTab === 'animated' && (files?.gifUrl || files?.webmUrl) && (
                <div className="w-full bg-[#FAF7F0] rounded-2xl p-6 sm:p-9 flex flex-col items-center justify-center relative min-h-[460px] border border-[#2B2B2B]/8">
                  <div className="mb-5 inline-flex flex-wrap items-center justify-center gap-1 p-1 rounded-xl border border-[#2B2B2B]/10 bg-white shadow-2xs">
                    {files.webmUrl && (
                      <button
                        type="button"
                        onClick={() => setAnimationFormat('video')}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          animationFormat === 'video' ? 'bg-[#425D9A] text-white' : 'text-[#5C6573] hover:text-[#1E2D4D]'
                        }`}
                      >
                        Video Strip (MP4)
                      </button>
                    )}
                    {activeBoomerangUrl && (
                      <button
                        type="button"
                        onClick={() => setAnimationFormat('boomerang')}
                        className={`inline-flex items-center gap-1.5 px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          animationFormat === 'boomerang' ? 'bg-[#D12730] text-white' : 'text-[#5C6573] hover:text-[#1E2D4D]'
                        }`}
                      >
                        <RefreshCw className="w-3.5 h-3.5" />
                        <span>Boomerang</span>
                      </button>
                    )}
                    {files.gifUrl && (
                      <button
                        type="button"
                        onClick={() => setAnimationFormat('gif')}
                        className={`px-3.5 py-1.5 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                          animationFormat === 'gif' ? 'bg-[#425D9A] text-white' : 'text-[#5C6573] hover:text-[#1E2D4D]'
                        }`}
                      >
                        Animasi GIF
                      </button>
                    )}
                  </div>

                  <div className="relative max-h-[68vh] flex items-center justify-center">
                    {animationFormat === 'boomerang' && activeBoomerangUrl ? (
                      <video
                        key={activeBoomerangUrl}
                        src={activeBoomerangUrl}
                        autoPlay
                        loop
                        muted
                        playsInline
                        preload="metadata"
                        controls
                        onPlay={() => trackClaimVideoPlay('boomerang', activeBoomerangUrl)}
                        className="max-h-[64vh] w-auto max-w-full object-contain rounded-xl shadow-[0_20px_40px_-14px_rgba(24,34,52,0.28)]"
                      />
                    ) : animationFormat === 'video' && activeWebmUrl ? (
                      <video
                        key={activeWebmUrl}
                        src={activeWebmUrl}
                        autoPlay
                        loop
                        muted
                        playsInline
                        preload="metadata"
                        controls
                        onPlay={() => trackClaimVideoPlay('video_strip', activeWebmUrl)}
                        className="max-h-[64vh] w-auto max-w-full object-contain rounded-xl shadow-[0_20px_40px_-14px_rgba(24,34,52,0.28)]"
                      />
                    ) : activeGifUrl ? (
                      <img
                        key={activeGifUrl}
                        src={activeGifUrl}
                        alt="Animated Live Strip"
                        className="max-h-[64vh] w-auto max-w-full object-contain rounded-xl shadow-[0_20px_40px_-14px_rgba(24,34,52,0.28)]"
                      />
                    ) : activeWebmUrl ? (
                      <video
                        key={activeWebmUrl}
                        src={activeWebmUrl}
                        autoPlay
                        loop
                        muted
                        playsInline
                        preload="metadata"
                        controls
                        onPlay={() => trackClaimVideoPlay('video_strip', activeWebmUrl)}
                        className="max-h-[64vh] w-auto max-w-full object-contain rounded-xl shadow-[0_20px_40px_-14px_rgba(24,34,52,0.28)]"
                      />
                    ) : null}
                  </div>

                  <p className="text-xs text-[#5C6573] mt-5 text-center">
                    {animationFormat === 'boomerang'
                      ? (language === 'id'
                          ? 'Efek Boomerang bolak-balik cepat (MP4 H.264) siap langsung diputar di iPhone & Android.'
                          : 'Snappy ping-pong Boomerang MP4 ready to play & share on iOS and Android.')
                      : (language === 'id'
                          ? 'Video animasi MP4 H.264 mulus (kompatibel iPhone & Android) siap dibagikan.'
                          : 'Smooth H.264 MP4 live motion strip compatible with iOS & Android.')}
                  </p>
                </div>
              )}

              {/* Tab 2: Still Strip */}
              {activeMediaTab === 'strip' && activeStripUrl && (
                <div className="w-full bg-[#FAF7F0] rounded-2xl p-6 sm:p-9 flex flex-col items-center justify-center relative min-h-[460px] border border-[#2B2B2B]/8">
                  <span className="mb-5 inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-white border border-[#2B2B2B]/10 text-[#425D9A] text-xs font-semibold shadow-2xs">
                    <Sparkles className="w-3.5 h-3.5 text-[#D12730]" />
                    <span>{filterMode === 'original' ? 'Warna Asli / Original' : 'Hasil Cetak Resmi (Filter)'}</span>
                  </span>

                  <img
                    key={activeStripUrl}
                    src={activeStripUrl}
                    crossOrigin="anonymous"
                    alt="Framed Photo Strip"
                    className="max-h-[64vh] w-auto max-w-full object-contain rounded-lg shadow-[0_20px_42px_-14px_rgba(24,34,52,0.28)]"
                  />

                  <p className="text-xs text-[#5C6573] mt-5 text-center">
                    {language === 'id'
                      ? 'Format cetak resolusi tinggi siap disimpan atau dibagikan ke media sosial.'
                      : 'High-resolution print format ready for saving or social sharing.'}
                  </p>
                </div>
              )}

              {/* Tab 3: Raw Takes & Clips with Portapic-Inspired Carousel + Live Overlay Compositor */}
              {activeMediaTab === 'takes' && (
                <div className="space-y-7">
                  {activeRawStills.length > 0 && (() => {
                    const safeTakeIdx = Math.min(activeTakeIndex, activeRawStills.length - 1);
                    const currentRawSrc = activeRawStills[safeTakeIdx];
                    const displaySrc = overlaidTakeUrl || currentRawSrc;
                    const activeOverlayMeta = PHOTO_OVERLAYS.find((o) => o.id === activeOverlayId) || PHOTO_OVERLAYS[0];
                    return (
                      <div className="space-y-5">
                        {/* Featured Carousel + Live Overlay Studio */}
                        <div className="bg-[#FAF7F0] rounded-2xl border border-[#2B2B2B]/10 p-4 sm:p-6 space-y-5">
                          <div className="flex flex-wrap items-center justify-between gap-2">
                            <div className="flex items-center gap-2.5">
                              <span className="w-2.5 h-2.5 rounded-full bg-[#E85B28]" aria-hidden="true" />
                              <h4 className="font-display text-sm sm:text-base font-extrabold text-[#1E2D4D]">
                                {language === 'id' ? 'Foto Satuan & Tambah Overlay' : 'Raw Photos & Live Overlays'}
                              </h4>
                              <span className="px-2.5 py-0.5 rounded-full bg-[#FFD100] text-[#1E2D4D] text-[11px] font-mono font-bold whitespace-nowrap shrink-0">
                                {safeTakeIdx + 1} / {activeRawStills.length}
                              </span>
                            </div>
                            <span className="text-[11px] text-[#5C6573]">
                              {language === 'id' ? 'Ganti pose lalu coba bingkai overlay instan' : 'Browse poses & apply instant frame overlays'}
                            </span>
                          </div>

                          {/* Carousel Viewport */}
                          <div className="relative max-w-2xl mx-auto">
                            <div className="relative aspect-[4/3] w-full rounded-2xl overflow-hidden bg-[#141D33] border border-[#2B2B2B]/12 shadow-md flex items-center justify-center">
                              {overlayGenerating ? (
                                <StudioLoader variant="dark" compact label={language === 'id' ? 'Memasang overlay…' : 'Applying overlay…'} />
                              ) : (
                                <img
                                  key={`${safeTakeIdx}-${activeOverlayId}-${filterMode}`}
                                  src={displaySrc}
                                  crossOrigin="anonymous"
                                  alt={`Pose ${safeTakeIdx + 1}`}
                                  className="w-full h-full object-contain"
                                />
                              )}
                            </div>

                            {activeRawStills.length > 1 && (
                              <>
                                <button
                                  type="button"
                                  onClick={() =>
                                    setActiveTakeIndex((prev) => (prev - 1 + activeRawStills.length) % activeRawStills.length)
                                  }
                                  aria-label={language === 'id' ? 'Foto sebelumnya' : 'Previous photo'}
                                  className="cam-icon-button absolute left-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/95 hover:bg-white border border-[#2B2B2B]/15 text-[#1E2D4D] shadow-md flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
                                >
                                  <ChevronLeft className="w-5 h-5" />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => setActiveTakeIndex((prev) => (prev + 1) % activeRawStills.length)}
                                  aria-label={language === 'id' ? 'Foto berikutnya' : 'Next photo'}
                                  className="cam-icon-button absolute right-3 top-1/2 -translate-y-1/2 w-10 h-10 rounded-full bg-white/95 hover:bg-white border border-[#2B2B2B]/15 text-[#1E2D4D] shadow-md flex items-center justify-center transition-transform active:scale-95 cursor-pointer"
                                >
                                  <ChevronRight className="w-5 h-5" />
                                </button>
                              </>
                            )}
                          </div>

                          {/* Live TAMBAH OVERLAY Picker Strip */}
                          <div className="max-w-2xl mx-auto space-y-2.5">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-bold uppercase tracking-wider text-[#1E2D4D] text-[11px]">
                                {language === 'id' ? 'TAMBAH OVERLAY' : 'ADD LIVE OVERLAY'}
                              </span>
                              <span className="text-[11px] font-semibold text-[#425D9A]">
                                {language === 'id' ? activeOverlayMeta.nameId : activeOverlayMeta.nameEn}
                              </span>
                            </div>

                            <div className="grid grid-cols-3 sm:grid-cols-6 gap-2">
                              {PHOTO_OVERLAYS.map((ov) => {
                                const selected = activeOverlayId === ov.id;
                                return (
                                  <button
                                    key={ov.id}
                                    type="button"
                                    onClick={() => {
                                      setActiveOverlayId(ov.id);
                                      if (ov.id !== 'none') trackClaimEdit('overlay', ov.id);
                                    }}
                                    className={`p-2 rounded-xl border text-center transition-all flex flex-col items-center gap-1.5 cursor-pointer ${
                                      selected
                                        ? 'bg-[#EEF2FA] border-[#425D9A] ring-2 ring-[#425D9A]/20'
                                        : 'bg-white border-[#2B2B2B]/10 hover:border-[#425D9A]/45'
                                    }`}
                                  >
                                    <span
                                      className="w-full h-9 rounded-lg border-2 flex items-center justify-center text-[9px] font-mono font-bold"
                                      style={{
                                        backgroundColor: ov.previewBg,
                                        borderColor: ov.previewBorder,
                                        color: ov.previewAccent,
                                      }}
                                      aria-hidden="true"
                                    >
                                      {ov.id === 'none'
                                        ? 'RAW'
                                        : ov.id === 'camcorder-rec'
                                        ? '● REC'
                                        : ov.id === 'pink-hearts'
                                        ? '♥♥♥'
                                        : ov.id === 'yellow-sticker'
                                        ? '>///<'
                                        : ov.id === 'torn-cheese'
                                        ? 'cheese!'
                                        : 'PP 3.0'}
                                    </span>
                                    <span className="text-[10.5px] font-bold text-[#1E2D4D] leading-tight line-clamp-1">
                                      {language === 'id' ? ov.nameId : ov.nameEn}
                                    </span>
                                  </button>
                                );
                              })}
                            </div>

                            {/* Primary Download CTA for Active Slide */}
                            <div className="pt-2 flex flex-col sm:flex-row items-stretch sm:items-center justify-center gap-2.5">
                              <a
                                href={activeOverlayId === 'none' ? getDownloadUrl(currentRawSrc) : displaySrc}
                                download={`powerplay-pose-${safeTakeIdx + 1}-${activeOverlayId}-${filterMode}.png`}
                                onClick={() => trackClaimDownload(`raw_pose_${safeTakeIdx + 1}_${activeOverlayId}`, currentRawSrc)}
                                className="inline-flex items-center justify-center gap-2 h-11 px-6 rounded-xl bg-[#D12730] hover:bg-[#B81F28] text-white text-xs sm:text-sm font-bold shadow-xs transition-colors"
                              >
                                <Download className="w-4 h-4" />
                                <span>
                                  {activeOverlayId === 'none'
                                    ? (language === 'id' ? `Unduh Foto Pose #${safeTakeIdx + 1}` : `Download Pose #${safeTakeIdx + 1}`)
                                    : (language === 'id'
                                        ? `Unduh Pose #${safeTakeIdx + 1} (${activeOverlayMeta.nameId})`
                                        : `Download Pose #${safeTakeIdx + 1} (${activeOverlayMeta.nameEn})`)}
                                </span>
                              </a>
                            </div>
                          </div>
                        </div>

                        {/* Quick All-Pose Thumbnail Grid */}
                        <div>
                          <p className="text-xs font-bold text-[#5C6573] mb-2.5">
                            {language === 'id' ? 'Semua Pose Satuan (Klik untuk memilih)' : 'All Individual Poses (Click to select)'}
                          </p>
                          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
                            {activeRawStills.map((src, idx) => {
                              const isCurrent = idx === safeTakeIdx;
                              return (
                                <div
                                  key={idx}
                                  className={`group rounded-2xl border overflow-hidden bg-white flex flex-col transition-all ${
                                    isCurrent
                                      ? 'border-[#425D9A] ring-2 ring-[#425D9A]/20 shadow-sm'
                                      : 'border-[#2B2B2B]/10 hover:border-[#425D9A]/45'
                                  }`}
                                >
                                  <button
                                    type="button"
                                    onClick={() => setActiveTakeIndex(idx)}
                                    className="relative aspect-[4/3] w-full overflow-hidden bg-[#FAF7F0] cursor-pointer text-left"
                                  >
                                    <img
                                      src={src}
                                      crossOrigin="anonymous"
                                      alt={`Raw Photo ${idx + 1}`}
                                      className="w-full h-full object-cover transition-transform group-hover:scale-105 duration-200"
                                    />
                                    <span className="absolute bottom-2 left-2 px-2 py-0.5 rounded-md bg-[#1E2D4D]/85 text-white text-[10px] font-mono font-semibold">
                                      #{idx + 1}
                                    </span>
                                  </button>
                                  <div className="p-2.5 bg-white flex items-center justify-between border-t border-[#2B2B2B]/8">
                                    <span className="text-xs font-semibold text-[#1E2D4D]">Pose {idx + 1}</span>
                                    <a
                                      href={getDownloadUrl(src)}
                                      download={`raw-photo-${idx + 1}-${filterMode}.png`}
                                      onClick={() => trackClaimDownload(`raw_pose_${idx + 1}`, src)}
                                      className="p-1.5 rounded-lg bg-[#FAF7F0] hover:bg-[#425D9A] text-[#425D9A] hover:text-white transition-colors"
                                      title="Unduh foto asli HD ini"
                                    >
                                      <Download className="w-3.5 h-3.5" />
                                    </a>
                                  </div>
                                </div>
                              );
                            })}
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {activeRawVideos.length > 0 && (
                    <div className="pt-4 border-t border-[#2B2B2B]/8">
                      <h4 className="text-sm font-bold text-[#1E2D4D] mb-3 flex items-center gap-2">
                        <Film className="w-4 h-4 text-[#D12730]" />
                        <span>
                          {language === 'id' ? 'Klip Video Bergerak' : 'Moving Video Clips'} ({activeRawVideos.length})
                        </span>
                      </h4>
                      <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-4">
                        {activeRawVideos.map((videoSrc, idx) => (
                          <div
                            key={idx}
                            className="group rounded-2xl border border-[#2B2B2B]/10 overflow-hidden bg-white flex flex-col shadow-xs hover:shadow-md transition-all"
                          >
                            <div className="relative aspect-[4/3] w-full overflow-hidden bg-black/5">
                              <video
                                src={videoSrc}
                                autoPlay loop muted playsInline preload="metadata" controls
                                onPlay={() => trackClaimVideoPlay(`raw_clip_${idx + 1}`, videoSrc)}
                                style={{
                                  filter:
                                    filterMode === 'filtered' && sessionDetail?.metadata?.filterType
                                      ? resolveFilterCss(sessionDetail.metadata.filterType)
                                      : undefined,
                                }}
                                className="w-full h-full object-cover"
                              />
                            </div>
                            <div className="p-2.5 bg-white flex items-center justify-between border-t border-[#2B2B2B]/8">
                              <span className="text-xs font-semibold text-[#1E2D4D]">Klip {idx + 1}</span>
                              <a
                                href={getDownloadUrl(videoSrc)}
                                download={`raw-clip-${idx + 1}-${filterMode}.${videoSrc.includes('.mp4') ? 'mp4' : 'webm'}`}
                                onClick={() => trackClaimDownload(`raw_clip_${idx + 1}`, videoSrc)}
                                className="p-1.5 rounded-lg bg-[#FAF7F0] hover:bg-[#425D9A] text-[#425D9A] hover:text-white transition-colors"
                                title="Unduh klip video ini"
                              >
                                <Download className="w-3.5 h-3.5" />
                              </a>
                            </div>
                          </div>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              {/* Tab 4: 4R Photocard Art Studio (2-Column Editorial Workspace) */}
              {activeMediaTab === 'photocard' && activeStripUrl && (
                <div className="w-full bg-[#FAF7F0] rounded-2xl p-4 sm:p-6 border border-[#2B2B2B]/10">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
                    {/* Left: Realistic 4R (2:3) Photocard Art Preview */}
                    <div className="lg:col-span-5 lg:sticky lg:top-24 bg-gradient-to-b from-[#1D2B4E] to-[#3B2457] rounded-2xl p-5 sm:p-6 flex flex-col items-center justify-center border border-[#1E2D4D]/30 shadow-inner">
                      <div className="w-full max-w-[300px] sm:max-w-[330px] aspect-[2/3] rounded-2xl overflow-hidden relative bg-[#0E1526] ring-1 ring-white/15 shadow-[0_24px_54px_-12px_rgba(0,0,0,0.65)] flex items-center justify-center">
                        {photocardImageUrl && !photocardGenerating ? (
                          <img
                            key={`${photocardTemplateId}-${filterMode}`}
                            src={photocardImageUrl}
                            alt="Pratinjau Photocard Art 4R"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <StudioLoader
                            variant="dark"
                            compact
                            label={language === 'id' ? 'Menyusun Photocard 4R…' : 'Rendering 4R Photocard…'}
                          />
                        )}
                      </div>

                      <div className="mt-4 flex items-center gap-2 text-[11px] font-medium text-white/75">
                        <LayoutGrid className="w-3.5 h-3.5 text-[#FFD100]" />
                        <span>
                          {language === 'id'
                            ? '1200 × 1800 px (4R) · Siap cetak & simpan koleksi'
                            : '1200 × 1800 px (4R) · Print-ready collectible art'}
                        </span>
                      </div>
                    </div>

                    {/* Right: Clean White 4R Photocard Theme Picker & Controls */}
                    <div className="lg:col-span-7 bg-white rounded-2xl border border-[#2B2B2B]/10 p-5 sm:p-6 shadow-2xs flex flex-col gap-5">
                      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#2B2B2B]/8">
                        <div>
                          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#5B2C6F] mb-1">
                            <Sparkles className="w-3.5 h-3.5 text-[#D12730]" />
                            <span>{language === 'id' ? 'Studio Photocard Art 4R' : '4R Photocard Art Studio'}</span>
                          </div>
                          <h3 className="font-display text-lg sm:text-xl font-extrabold text-[#1E2D4D] tracking-tight">
                            {language === 'id' ? 'Pilih Desain Photocard & Kolase 4R' : 'Choose 4R Photocard Art Style'}
                          </h3>
                          <p className="text-xs text-[#5C6573] mt-0.5">
                            {language === 'id'
                              ? 'Dari halaman koran vintage, Bento 5-foto, kartu musik, hingga photocard holografik.'
                              : 'From vintage newsprint and 5-photo bento to music cards and holo collectibles.'}
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-full bg-[#FAF7F0] border border-[#2B2B2B]/10 text-[11px] font-mono font-bold text-[#1E2D4D] shrink-0">
                          {PHOTOCARD_TEMPLATES.length} {language === 'id' ? 'Desain' : 'Designs'}
                        </span>
                      </div>

                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                        {PHOTOCARD_TEMPLATES.map((tpl) => {
                          const active = photocardTemplateId === tpl.id;
                          return (
                            <button
                              key={tpl.id}
                              type="button"
                              onClick={() => {
                                setPhotocardTemplateId(tpl.id);
                                trackClaimEdit('photocard_4r', tpl.id);
                              }}
                              className={`group p-3 rounded-xl border text-left transition-all flex items-start justify-between gap-3 cursor-pointer ${
                                active
                                  ? 'bg-[#F4EEF8] border-[#5B2C6F] ring-2 ring-[#5B2C6F]/15 shadow-2xs'
                                  : 'bg-white border-[#2B2B2B]/10 hover:border-[#5B2C6F]/45 hover:bg-[#FAF7F0]/70'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 mb-1">
                                  <span
                                    className={`inline-block px-1.5 py-0.5 rounded text-[9.5px] font-bold uppercase tracking-wider ${
                                      active
                                        ? 'bg-[#5B2C6F] text-white'
                                        : 'bg-[#FAF7F0] text-[#5C6573] border border-[#2B2B2B]/8'
                                    }`}
                                  >
                                    {language === 'id' ? tpl.badgeId : tpl.badgeEn}
                                  </span>
                                  {active && <Check className="w-3.5 h-3.5 text-[#5B2C6F] shrink-0" />}
                                </div>
                                <span className="block text-xs sm:text-[13px] font-bold text-[#1E2D4D] truncate">
                                  {language === 'id' ? tpl.nameId : tpl.nameEn}
                                </span>
                                <span className="block text-[11px] text-[#5C6573] mt-0.5 line-clamp-1">
                                  {language === 'id' ? tpl.descId : tpl.descEn}
                                </span>
                              </div>
                              <div className="flex flex-col gap-1 shrink-0 pt-0.5" aria-hidden="true">
                                {tpl.swatches.map((hex, sIdx) => (
                                  <span
                                    key={sIdx}
                                    className="w-3.5 h-3.5 rounded-full border border-black/15 shadow-2xs"
                                    style={{ backgroundColor: hex }}
                                  />
                                ))}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      <div className="pt-1">
                        <label
                          htmlFor="photocard-custom-headline"
                          className="block text-xs font-bold text-[#1E2D4D] mb-1.5"
                        >
                          {language === 'id' ? 'Judul / Headline Kustom Opsional' : 'Optional Custom Headline'}
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            id="photocard-custom-headline"
                            type="text"
                            maxLength={32}
                            value={photocardHeadline}
                            onChange={(e) => setPhotocardHeadline(e.target.value)}
                            placeholder={language === 'id' ? 'Misal: Best Crew 2026 atau Nama Geng' : 'e.g. Best Crew 2026'}
                            className="flex-1 h-10 px-3.5 rounded-xl bg-[#FAF7F0] border border-[#2B2B2B]/12 text-xs font-medium text-[#2B2B2B] placeholder-[#5C6573]/60 focus:outline-none focus:bg-white focus:border-[#5B2C6F] focus:ring-3 focus:ring-[#5B2C6F]/10 transition-all"
                          />
                          {photocardHeadline && (
                            <button
                              type="button"
                              onClick={() => setPhotocardHeadline('')}
                              className="h-10 px-3 rounded-xl border border-[#2B2B2B]/12 bg-white hover:bg-[#FAF7F0] text-xs font-semibold text-[#5C6573] cursor-pointer"
                            >
                              {language === 'id' ? 'Reset' : 'Clear'}
                            </button>
                          )}
                        </div>
                      </div>

                      <div className="pt-3 border-t border-[#2B2B2B]/8 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                        <a
                          href={photocardImageUrl || '#'}
                          download={`powerplay-photocard-4r-${photocardTemplateId}-${filterMode}.jpg`}
                          onClick={() => trackClaimDownload(`photocard_${photocardTemplateId}`, 'strip')}
                          aria-disabled={!photocardImageUrl || photocardGenerating}
                          className={`flex-1 inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-[#5B2C6F] hover:bg-[#472059] text-white text-sm font-bold shadow-xs transition-colors ${
                            !photocardImageUrl || photocardGenerating ? 'opacity-50 pointer-events-none' : ''
                          }`}
                        >
                          <Download className="w-4 h-4" />
                          <span>{language === 'id' ? 'Unduh Photocard 4R (HD)' : 'Download 4R Photocard (HD)'}</span>
                        </a>

                        <button
                          type="button"
                          onClick={handleSharePhotocard}
                          disabled={!photocardImageUrl || photocardGenerating}
                          className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl border border-[#2B2B2B]/14 bg-white hover:bg-[#FAF7F0] text-[#1E2D4D] text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Share2 className="w-4 h-4 text-[#5B2C6F]" />
                          <span>{language === 'id' ? 'Bagikan' : 'Share'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}

              {/* Tab 4: 9:16 Story Poster Studio (2-Column Editorial Workspace) */}
              {activeMediaTab === 'story' && activeStripUrl && (
                <div className="w-full bg-[#FAF7F0] rounded-2xl p-4 sm:p-6 border border-[#2B2B2B]/10">
                  <div className="grid grid-cols-1 lg:grid-cols-12 gap-5 sm:gap-6 items-start">
                    {/* Left: Realistic 9:16 Phone Story Preview Stage */}
                    <div className="lg:col-span-5 lg:sticky lg:top-24 bg-gradient-to-b from-[#17233D] to-[#11192D] rounded-2xl p-5 sm:p-6 flex flex-col items-center justify-center border border-[#1E2D4D]/30 shadow-inner">
                      <div className="w-full max-w-[290px] sm:max-w-[310px] aspect-[9/16] rounded-[26px] overflow-hidden relative bg-[#0E1526] ring-1 ring-white/15 shadow-[0_24px_54px_-12px_rgba(0,0,0,0.65)] flex items-center justify-center">
                        {/* Subtle preview-only IG Story progress bar cue */}
                        <div className="pointer-events-none absolute top-3 inset-x-3.5 z-10 flex gap-1.5 opacity-80" aria-hidden="true">
                          <span className="h-[2.5px] flex-1 rounded-full bg-white" />
                          <span className="h-[2.5px] flex-1 rounded-full bg-white/35" />
                          <span className="h-[2.5px] flex-1 rounded-full bg-white/35" />
                        </div>

                        {storyImageUrl && !storyGenerating ? (
                          <img
                            key={`${storyTemplateId}-${filterMode}`}
                            src={storyImageUrl}
                            alt="Pratinjau Instagram Story 9:16"
                            className="w-full h-full object-cover"
                          />
                        ) : (
                          <StudioLoader
                            variant="dark"
                            compact
                            label={language === 'id' ? 'Menyusun Story…' : 'Rendering Story…'}
                          />
                        )}
                      </div>

                      <div className="mt-4 flex items-center gap-2 text-[11px] font-medium text-white/70">
                        <Smartphone className="w-3.5 h-3.5 text-[#FFD100]" />
                        <span>
                          {language === 'id'
                            ? '1080 × 1920 px · Langsung pas di IG Story & TikTok'
                            : '1080 × 1920 px · Ready for IG Story & TikTok'}
                        </span>
                      </div>
                    </div>

                    {/* Right: Clean White Theme Selector & Export Controls */}
                    <div className="lg:col-span-7 bg-white rounded-2xl border border-[#2B2B2B]/10 p-5 sm:p-6 shadow-2xs flex flex-col gap-5">
                      <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-[#2B2B2B]/8">
                        <div>
                          <div className="inline-flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-[0.12em] text-[#425D9A] mb-1">
                            <Palette className="w-3.5 h-3.5 text-[#D12730]" />
                            <span>{language === 'id' ? 'Studio Story 9:16' : '9:16 Story Studio'}</span>
                          </div>
                          <h3 className="font-display text-lg sm:text-xl font-extrabold text-[#1E2D4D] tracking-tight">
                            {language === 'id' ? 'Pilih Desain Poster Story' : 'Choose Your Story Layout'}
                          </h3>
                          <p className="text-xs text-[#5C6573] mt-0.5">
                            {language === 'id'
                              ? `Tersedia ${STORY_TEMPLATES.length} variasi desain siap unggah selaras dengan tema PowerPlay 3.0.`
                              : `${STORY_TEMPLATES.length} curated layouts tailored to PowerPlay 3.0 aesthetics.`}
                          </p>
                        </div>
                        <span className="px-2.5 py-1 rounded-full bg-[#FAF7F0] border border-[#2B2B2B]/10 text-[11px] font-mono font-bold text-[#1E2D4D] shrink-0">
                          {STORY_TEMPLATES.length} {language === 'id' ? 'Tema' : 'Themes'}
                        </span>
                      </div>

                      {/* 12 Visual Theme Cards */}
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-h-[430px] overflow-y-auto pr-1">
                        {STORY_TEMPLATES.map((tpl) => {
                          const active = storyTemplateId === tpl.id;
                          return (
                            <button
                              key={tpl.id}
                              type="button"
                              onClick={() => {
                                setStoryTemplateId(tpl.id);
                                trackClaimEdit('story_916', tpl.id);
                              }}
                              className={`group p-3 rounded-xl border text-left transition-all flex items-start justify-between gap-3 cursor-pointer ${
                                active
                                  ? 'bg-[#EEF2FA] border-[#425D9A] ring-2 ring-[#425D9A]/15 shadow-2xs'
                                  : 'bg-white border-[#2B2B2B]/10 hover:border-[#425D9A]/45 hover:bg-[#FAF7F0]/70'
                              }`}
                            >
                              <div className="min-w-0 flex-1">
                                <div className="flex items-center gap-1.5 mb-1">
                                  <span
                                    className={`inline-block px-1.5 py-0.5 rounded text-[9.5px] font-bold uppercase tracking-wider ${
                                      active
                                        ? 'bg-[#425D9A] text-white'
                                        : 'bg-[#FAF7F0] text-[#5C6573] border border-[#2B2B2B]/8'
                                    }`}
                                  >
                                    {language === 'id' ? tpl.badgeId : tpl.badgeEn}
                                  </span>
                                  {active && (
                                    <Check className="w-3.5 h-3.5 text-[#425D9A] shrink-0" />
                                  )}
                                </div>
                                <span className="block text-xs sm:text-[13px] font-bold text-[#1E2D4D] truncate">
                                  {language === 'id' ? tpl.nameId : tpl.nameEn}
                                </span>
                                <span className="block text-[11px] text-[#5C6573] mt-0.5 line-clamp-1">
                                  {language === 'id' ? tpl.descId : tpl.descEn}
                                </span>
                              </div>

                              {/* 3-Color Palette Swatch Chip */}
                              <div
                                className="flex flex-col gap-1 shrink-0 pt-0.5"
                                aria-hidden="true"
                              >
                                {tpl.swatches.map((hex, sIdx) => (
                                  <span
                                    key={sIdx}
                                    className="w-3.5 h-3.5 rounded-full border border-black/15 shadow-2xs"
                                    style={{ backgroundColor: hex }}
                                  />
                                ))}
                              </div>
                            </button>
                          );
                        })}
                      </div>

                      {/* Optional Custom Handle / Caption */}
                      <div className="pt-1">
                        <label
                          htmlFor="story-custom-tag"
                          className="block text-xs font-bold text-[#1E2D4D] mb-1.5"
                        >
                          {language === 'id'
                            ? 'Tag / Username Instagram Opsional'
                            : 'Optional Instagram Handle / Tag'}
                        </label>
                        <div className="flex items-center gap-2">
                          <input
                            id="story-custom-tag"
                            type="text"
                            maxLength={28}
                            value={storyCustomTag}
                            onChange={(e) => setStoryCustomTag(e.target.value)}
                            placeholder={language === 'id' ? 'Misal: @namakamu atau #SeruBareng' : 'e.g. @yourhandle'}
                            className="flex-1 h-10 px-3.5 rounded-xl bg-[#FAF7F0] border border-[#2B2B2B]/12 text-xs font-medium text-[#2B2B2B] placeholder-[#5C6573]/60 focus:outline-none focus:bg-white focus:border-[#425D9A] focus:ring-3 focus:ring-[#425D9A]/10 transition-all"
                          />
                          {storyCustomTag && (
                            <button
                              type="button"
                              onClick={() => setStoryCustomTag('')}
                              className="h-10 px-3 rounded-xl border border-[#2B2B2B]/12 bg-white hover:bg-[#FAF7F0] text-xs font-semibold text-[#5C6573] cursor-pointer"
                            >
                              {language === 'id' ? 'Reset' : 'Clear'}
                            </button>
                          )}
                        </div>
                      </div>

                      {/* Crisp Export Actions */}
                      <div className="pt-3 border-t border-[#2B2B2B]/8 flex flex-col sm:flex-row items-stretch sm:items-center gap-2.5">
                        <a
                          href={storyImageUrl || '#'}
                          download={`powerplay-story-${storyTemplateId}-${filterMode}.jpg`}
                          onClick={() => trackClaimDownload(`story_${storyTemplateId}`, 'strip')}
                          aria-disabled={!storyImageUrl || storyGenerating}
                          className={`flex-1 inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl bg-[#D12730] hover:bg-[#B81F28] text-white text-sm font-bold shadow-xs transition-colors ${
                            !storyImageUrl || storyGenerating ? 'opacity-50 pointer-events-none' : ''
                          }`}
                        >
                          <Download className="w-4 h-4" />
                          <span>{language === 'id' ? 'Unduh Story 9:16 (HD)' : 'Download 9:16 Story (HD)'}</span>
                        </a>

                        <button
                          type="button"
                          onClick={handleShareStoryImage}
                          disabled={!storyImageUrl || storyGenerating}
                          className="inline-flex items-center justify-center gap-2 h-11 px-5 rounded-xl border border-[#2B2B2B]/14 bg-white hover:bg-[#FAF7F0] text-[#1E2D4D] text-sm font-semibold transition-colors cursor-pointer disabled:opacity-50"
                        >
                          <Share2 className="w-4 h-4 text-[#425D9A]" />
                          <span>{language === 'id' ? 'Bagikan ke Sosmed' : 'Share to Social'}</span>
                        </button>
                      </div>
                    </div>
                  </div>
                </div>
              )}
                </>
              )}
            </div>
          </section>
        )}

        {/* Portapic-Inspired Utility Suite: Reprint Code + Send to Email + Collapsible Media Details */}
        {isUnlocked && files && !isMediaPending && (
          <section className="grid grid-cols-1 md:grid-cols-12 gap-4 items-start">
            {/* KODE PRINT Reprint Card */}
            <div className="md:col-span-6 bg-gradient-to-br from-[#FFF9E6] to-[#FAF4E0] rounded-2xl border border-[#FFD100]/65 p-5 shadow-2xs space-y-3">
              <div className="flex items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <span className="w-8 h-8 rounded-lg bg-white border border-[#2B2B2B]/10 text-[#1E2D4D] flex items-center justify-center shadow-2xs">
                    <Printer className="w-4 h-4 text-[#D12730]" />
                  </span>
                  <span className="text-xs font-extrabold uppercase tracking-[0.12em] text-[#1E2D4D]">
                    {language === 'id' ? 'Kode Print Ulang' : 'Reprint Code'}
                  </span>
                </div>
                <button
                  type="button"
                  onClick={handleCopyPrintCode}
                  className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-white hover:bg-[#FAF7F0] border border-[#2B2B2B]/12 text-[11px] font-semibold text-[#1E2D4D] transition-colors cursor-pointer"
                >
                  {copiedPrintCode ? <Check className="w-3.5 h-3.5 text-emerald-600" /> : <Copy className="w-3.5 h-3.5 text-[#425D9A]" />}
                  <span>{copiedPrintCode ? (language === 'id' ? 'Tersalin' : 'Copied') : (language === 'id' ? 'Salin' : 'Copy')}</span>
                </button>
              </div>

              <div className="w-full py-2.5 px-4 rounded-xl bg-white border border-[#2B2B2B]/12 text-center font-mono text-base sm:text-lg font-extrabold tracking-[0.26em] text-[#1E2D4D] select-all shadow-inner">
                {printCodeFormatted}
              </div>

              <p className="text-[11.5px] text-[#5C6573] leading-relaxed">
                {language === 'id'
                  ? 'Tunjukkan kode ini kepada petugas di bilik foto PowerPlay 3.0 apabila ingin mencetak ulang photostrip Anda.'
                  : 'Show this code to our operator at the PowerPlay 3.0 booth to reprint your strip.'}
              </p>
            </div>

            {/* Kirim ke Email + Collapsible Detail Media */}
            <div className="md:col-span-6 space-y-3">
              <div className="bg-white rounded-2xl border border-[#2B2B2B]/10 p-5 shadow-2xs flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div className="flex items-start gap-3">
                  <span className="w-9 h-9 rounded-xl bg-[#425D9A]/10 text-[#425D9A] flex items-center justify-center shrink-0">
                    <Mail className="w-4 h-4" />
                  </span>
                  <div>
                    <h4 className="font-display text-sm font-bold text-[#1E2D4D]">
                      {language === 'id' ? 'Kirim Soft-File ke Email' : 'Send Gallery Link via Email'}
                    </h4>
                    <p className="text-[11.5px] text-[#5C6573] mt-0.5">
                      {language === 'id'
                        ? 'Simpan tautan unduhan ke kotak masuk agar mudah dibuka kapan saja.'
                        : 'Email this private claim link to yourself or friends without rescanning QR.'}
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => {
                    setDeliveryEmail(lead?.email || currentUser?.email || '');
                    setEmailFeedback(null);
                    setEmailModalOpen(true);
                  }}
                  className="inline-flex items-center justify-center gap-1.5 px-4 py-2.5 rounded-xl bg-[#1E2D4D] hover:bg-[#425D9A] text-white text-xs font-bold transition-colors shrink-0 cursor-pointer"
                >
                  <Send className="w-3.5 h-3.5" />
                  <span>{language === 'id' ? 'Kirim Email' : 'Email Link'}</span>
                </button>
              </div>

              {/* Collapsible Detail Media Accordion */}
              <div className="bg-white rounded-2xl border border-[#2B2B2B]/10 shadow-2xs overflow-hidden">
                <button
                  type="button"
                  onClick={() => {
                    const nextOpen = !detailsOpen;
                    setDetailsOpen(nextOpen);
                    if (nextOpen && sessionDetail) {
                      trackGalleryEvent({
                        eventId: sessionDetail.event?.id,
                        eventSlug: sessionDetail.event?.slug,
                        mediaId: resolveClaimMediaId('strip'),
                        action: 'MEDIA_INFO_OPEN',
                        metadata: {
                          channel: 'qr_claim',
                          source: 'qr_claim',
                          sessionKey: sessionDetail.sessionId,
                          shortCode: printCodeFormatted,
                        },
                      });
                    }
                  }}
                  aria-expanded={detailsOpen}
                  className="w-full px-5 py-3.5 flex items-center justify-between text-left hover:bg-[#FAF7F0]/60 transition-colors cursor-pointer"
                >
                  <span className="inline-flex items-center gap-2 text-xs font-bold text-[#1E2D4D]">
                    <Info className="w-4 h-4 text-[#425D9A]" />
                    <span>{language === 'id' ? 'Detail Media & Ringkasan Berkas' : 'Media Details & File Summary'}</span>
                  </span>
                  <ChevronDown
                    className={`w-4 h-4 text-[#5C6573] transition-transform duration-200 ${detailsOpen ? 'rotate-180' : ''}`}
                  />
                </button>

                {detailsOpen && (
                  <div className="px-5 pb-4 pt-1 border-t border-[#2B2B2B]/8 grid grid-cols-1 sm:grid-cols-2 gap-2.5 text-xs">
                    <div className="p-3 rounded-xl bg-[#FAF7F0] border border-[#2B2B2B]/8">
                      <span className="block text-[10px] font-mono uppercase tracking-wider text-[#5C6573]">
                        {language === 'id' ? 'Ringkasan Media' : 'Media Summary'}
                      </span>
                      <strong className="text-[#1E2D4D] mt-0.5 block">
                        {(files?.stripUrl ? 1 : 0) + activeRawStills.length} Foto · {(files?.webmUrl ? 1 : 0) + (files?.gifUrl ? 1 : 0) + activeRawVideos.length} Video/GIF
                      </strong>
                    </div>
                    <div className="p-3 rounded-xl bg-[#FAF7F0] border border-[#2B2B2B]/8">
                      <span className="block text-[10px] font-mono uppercase tracking-wider text-[#5C6573]">
                        {language === 'id' ? 'Format Tersedia' : 'Available Formats'}
                      </span>
                      <strong className="text-[#1E2D4D] mt-0.5 block">
                        2R Strip · 4R Photocard · Story 9:16
                      </strong>
                    </div>
                    <div className="p-3 rounded-xl bg-[#FAF7F0] border border-[#2B2B2B]/8 sm:col-span-2">
                      <span className="block text-[10px] font-mono uppercase tracking-wider text-[#5C6573]">
                        {language === 'id' ? 'ID Sesi Photobooth' : 'Session ID'}
                      </span>
                      <strong className="text-[#1E2D4D] font-mono text-[11px] break-all mt-0.5 block">
                        {token}
                      </strong>
                    </div>
                  </div>
                )}
              </div>
            </div>
          </section>
        )}

        {/* Email Delivery Modal */}
        {emailModalOpen && (
          <div
            className="fixed inset-0 z-50 bg-[#1E2D4D]/65 backdrop-blur-sm flex items-center justify-center p-4"
            onClick={() => setEmailModalOpen(false)}
            role="dialog"
            aria-modal="true"
            aria-labelledby="email-delivery-title"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative w-full max-w-md bg-white rounded-3xl border border-[#2B2B2B]/12 shadow-2xl overflow-hidden"
            >
              <div className="pp-palette-bar" aria-hidden="true" />
              <div className="p-6 sm:p-7 space-y-4">
                <div className="flex items-start justify-between gap-3">
                  <div>
                    <span className="text-[11px] font-bold uppercase tracking-wider text-[#425D9A]">
                      PowerPlay 3.0 · CAM.
                    </span>
                    <h3 id="email-delivery-title" className="font-display text-lg font-extrabold text-[#1E2D4D] mt-0.5">
                      {language === 'id' ? 'Kirim Soft-File ke Email' : 'Send Soft-File Link to Email'}
                    </h3>
                  </div>
                  <button
                    type="button"
                    onClick={() => setEmailModalOpen(false)}
                    className="cam-icon-button p-1.5 rounded-xl bg-[#FAF7F0] text-[#5C6573] hover:text-[#1E2D4D] cursor-pointer"
                    aria-label="Tutup"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <p className="text-xs text-[#5C6573] leading-relaxed">
                  {language === 'id'
                    ? 'Kami kirimkan tautan halaman galeri ini langsung ke email Anda sehingga semua foto, video, Photocard 4R, dan Story 9:16 bisa dibuka tanpa scan QR lagi.'
                    : 'We will send this gallery link directly to your inbox so you can access all photos, 4R Photocards, and 9:16 Stories anytime.'}
                </p>

                <form onSubmit={handleSendEmailSubmit} className="space-y-3.5">
                  <div>
                    <label htmlFor="delivery-email-input" className="block text-xs font-bold text-[#1E2D4D] mb-1.5">
                      {language === 'id' ? 'Alamat Email Tujuan' : 'Destination Email'}
                    </label>
                    <input
                      id="delivery-email-input"
                      type="email"
                      required
                      value={deliveryEmail}
                      onChange={(e) => setDeliveryEmail(e.target.value)}
                      placeholder="nama@email.com"
                      className="w-full h-11 px-3.5 rounded-xl bg-[#FAF7F0] border border-[#2B2B2B]/14 text-sm text-[#2B2B2B] focus:outline-none focus:bg-white focus:border-[#425D9A] focus:ring-4 focus:ring-[#425D9A]/10"
                    />
                  </div>

                  {emailFeedback && (
                    <div
                      role="status"
                      className={`p-3 rounded-xl text-xs font-medium flex items-center gap-2 ${
                        emailFeedback.ok
                          ? 'bg-emerald-50 border border-emerald-200 text-emerald-800'
                          : 'bg-red-50 border border-red-200 text-red-800'
                      }`}
                    >
                      {emailFeedback.ok ? (
                        <CheckCircle2 className="w-4 h-4 shrink-0" />
                      ) : (
                        <AlertCircle className="w-4 h-4 shrink-0" />
                      )}
                      <span>{emailFeedback.msg}</span>
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-2 pt-1">
                    <button
                      type="button"
                      onClick={() => setEmailModalOpen(false)}
                      className="px-4 py-2.5 rounded-xl border border-[#2B2B2B]/12 bg-white hover:bg-[#FAF7F0] text-xs font-semibold text-[#1E2D4D] cursor-pointer"
                    >
                      {language === 'id' ? 'Tutup' : 'Close'}
                    </button>
                    <button
                      type="submit"
                      disabled={emailSending}
                      className="inline-flex items-center gap-1.5 px-5 py-2.5 rounded-xl bg-[#D12730] hover:bg-[#B81F28] text-white text-xs font-bold shadow-xs transition-colors cursor-pointer disabled:opacity-50"
                    >
                      <Send className="w-3.5 h-3.5" />
                      <span>{emailSending ? (language === 'id' ? 'Mengirim…' : 'Sending…') : (language === 'id' ? 'Kirim Sekarang' : 'Send Now')}</span>
                    </button>
                  </div>
                </form>
              </div>
            </div>
          </div>
        )}

        {/* Unlock Card: Auto-Unlock if Logged In, OR 2-Option Choice (Login Akun vs Isi Data Diri) */}
        {!isUnlocked && (
          <div className="bg-white rounded-3xl border border-[#2B2B2B]/10 shadow-[0_18px_40px_-22px_rgba(24,34,52,0.14)] overflow-hidden">
            <div className="pp-palette-bar" aria-hidden="true" />
            <div className="p-6 sm:p-9">
              <div className="text-center pb-5 border-b border-[#2B2B2B]/8 mb-6">
                <div className="w-12 h-12 rounded-2xl bg-[#425D9A]/10 text-[#425D9A] flex items-center justify-center mx-auto mb-3.5">
                  <FileArchive className="w-6 h-6" />
                </div>
                <h3 className="font-display text-2xl font-extrabold text-[#1E2D4D]">
                  {language === 'id' ? 'Ambil kenangan lo.' : 'Get your photos.'}
                </h3>
                <p className="text-sm text-[#5C6573] mt-1.5 max-w-md mx-auto leading-relaxed">
                  {currentUser
                    ? (language === 'id'
                        ? `Masuk sebagai ${currentUser.name}`
                        : `Signed in as ${currentUser.name}`)
                    : (language === 'id'
                        ? 'Masuk dengan akun Anda atau isi data diri untuk mengunduh foto.'
                        : 'Sign in with your account or enter your details to download photos.')}
                </p>
              </div>

              {isMediaPending && (
                <div className="mb-5 p-3.5 rounded-xl bg-amber-50 border border-amber-300 text-amber-950 text-xs sm:text-sm flex items-start gap-2.5 max-w-lg mx-auto">
                  <RefreshCw className="w-4 h-4 text-amber-700 animate-spin shrink-0 mt-0.5" />
                  <div className="space-y-1 flex-1 min-w-0">
                    <p className="font-bold leading-snug">
                      {language === 'id'
                        ? `Foto sedang diunggah dari bilik photobooth (${displayUploadProgress}%)`
                        : `Photos are still uploading from the booth (${displayUploadProgress}%)`}
                    </p>
                    <p className="text-[11px] text-amber-900/85 leading-snug">
                      {language === 'id'
                        ? 'Anda sudah bisa masuk atau mengisi data diri sekarang. Foto & video akan langsung tampil otomatis begitu unggahan selesai (±20–45 detik).'
                        : 'You can sign in or fill in your details now. Photos & videos will appear automatically once the upload completes (~20–45s).'}
                    </p>
                  </div>
                </div>
              )}

              {formError && (
                <div role="alert" className="mb-5 p-3.5 rounded-xl bg-red-50 border border-red-200 text-red-700 text-xs sm:text-sm font-medium flex items-center gap-2 max-w-lg mx-auto">
                  <AlertCircle className="w-4 h-4 shrink-0" />
                  <span>{formError}</span>
                </div>
              )}

              {/* CASE A: ALREADY LOGGED IN -> ZERO FORM REQUIRED! */}
              {currentUser ? (
                <div className="max-w-lg mx-auto space-y-4">
                  <div className="p-4 rounded-2xl border border-emerald-200 bg-emerald-50/70 flex items-center gap-3">
                    <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                    <div className="min-w-0">
                      <strong className="block text-sm font-bold text-[#1E2D4D] truncate">
                        {currentUser.name}
                      </strong>
                      <span className="block text-xs text-[#5C6573] truncate">{currentUser.email}</span>
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => void triggerAccountUnlock()}
                    disabled={accountUnlocking}
                    className="w-full h-12 px-5 rounded-xl bg-[#D12730] hover:bg-[#B81F28] text-white text-sm font-bold shadow-[0_8px_18px_-8px_rgba(209,39,48,0.5)] transition-colors flex items-center justify-center gap-2 disabled:opacity-60 cursor-pointer"
                  >
                    {accountUnlocking ? (
                      <>
                        <RefreshCw className="w-4 h-4 animate-spin" />
                        <span>{language === 'id' ? 'Membuka foto dengan akunmu…' : 'Unlocking with your account…'}</span>
                      </>
                    ) : (
                      <>
                        <span>{language === 'id' ? 'Buka Foto Langsung dengan Akun Saya' : 'Unlock Instantly with My Account'}</span>
                        <ArrowRight className="w-4 h-4" />
                      </>
                    )}
                  </button>
                </div>
              ) : (
                /* CASE B: NOT LOGGED IN -> 2 OPTIONS: LOGIN AKUN (NO REGISTER!) OR ISI DATA DIRI */
                <div className="max-w-lg mx-auto space-y-5">
                  <div
                    className="grid grid-cols-2 gap-2 p-1.5 rounded-2xl bg-[#FAF7F0] border border-[#2B2B2B]/12"
                    role="tablist"
                    aria-label={language === 'id' ? 'Pilih metode klaim foto' : 'Choose claim method'}
                  >
                    <button
                      type="button"
                      role="tab"
                      aria-selected={unlockMode === 'account'}
                      onClick={() => {
                        setUnlockMode('account');
                        setFormError(null);
                      }}
                      className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        unlockMode === 'account'
                          ? 'bg-[#1E2D4D] text-white shadow-xs'
                          : 'text-[#5C6573] hover:text-[#1E2D4D]'
                      }`}
                    >
                      <LogIn className="w-4 h-4 shrink-0" />
                      <span>{language === 'id' ? 'Login Akun' : 'Sign In'}</span>
                    </button>
                    <button
                      type="button"
                      role="tab"
                      aria-selected={unlockMode === 'guest'}
                      onClick={() => {
                        setUnlockMode('guest');
                        setFormError(null);
                      }}
                      className={`py-2.5 px-3 rounded-xl text-xs sm:text-sm font-bold flex items-center justify-center gap-1.5 transition-all cursor-pointer ${
                        unlockMode === 'guest'
                          ? 'bg-[#D12730] text-white shadow-xs'
                          : 'text-[#5C6573] hover:text-[#1E2D4D]'
                      }`}
                    >
                      <User className="w-4 h-4 shrink-0" />
                      <span>{language === 'id' ? 'Isi Data Diri' : 'Guest Form'}</span>
                    </button>
                  </div>

                  {unlockMode === 'account' ? (
                    <form onSubmit={handleInlineAccountLogin} className="space-y-4">
                      <div>
                        <label htmlFor="claim-login-email" className="block text-xs font-semibold text-[#1E2D4D] mb-1.5">
                          {language === 'id' ? 'Email' : 'Email'} <span className="text-[#D12730]">*</span>
                        </label>
                        <div className="relative">
                          <Mail className="w-4 h-4 text-[#5C6573]/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="claim-login-email"
                            type="email"
                            required
                            autoComplete="email"
                            value={loginEmail}
                            onChange={(e) => setLoginEmail(e.target.value)}
                            placeholder="nama@email.com"
                            className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[#2B2B2B]/15 bg-[#FAF7F0]/50 focus:bg-white text-sm text-[#2B2B2B] placeholder-[#5C6573]/55 focus:border-[#425D9A] focus:ring-4 focus:ring-[#425D9A]/15 focus:outline-none transition-all"
                          />
                        </div>
                      </div>

                      <div>
                        <label htmlFor="claim-login-password" className="block text-xs font-semibold text-[#1E2D4D] mb-1.5">
                          {language === 'id' ? 'Kata Sandi' : 'Password'} <span className="text-[#D12730]">*</span>
                        </label>
                        <div className="relative">
                          <Lock className="w-4 h-4 text-[#5C6573]/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            id="claim-login-password"
                            type="password"
                            required
                            autoComplete="current-password"
                            value={loginPassword}
                            onChange={(e) => setLoginPassword(e.target.value)}
                            placeholder="Masukkan kata sandi"
                            className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[#2B2B2B]/15 bg-[#FAF7F0]/50 focus:bg-white text-sm text-[#2B2B2B] placeholder-[#5C6573]/55 focus:border-[#425D9A] focus:ring-4 focus:ring-[#425D9A]/15 focus:outline-none transition-all"
                          />
                        </div>
                      </div>

                      <button
                        type="submit"
                        disabled={submitting || accountUnlocking}
                        className="w-full h-12 px-5 rounded-xl bg-[#1E2D4D] hover:bg-[#425D9A] text-white text-sm font-bold shadow-sm transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                      >
                        {submitting || accountUnlocking ? (
                          <>
                            <RefreshCw className="w-4 h-4 animate-spin" />
                            <span>{language === 'id' ? 'Memverifikasi…' : 'Signing in…'}</span>
                          </>
                        ) : (
                          <>
                            <LogIn className="w-4 h-4" />
                            <span>{language === 'id' ? 'Masuk' : 'Sign In'}</span>
                          </>
                        )}
                      </button>

                      <p className="text-center text-xs text-[#5C6573]">
                        {language === 'id' ? 'Atau ' : 'Or '}
                        <button
                          type="button"
                          onClick={() => {
                            setUnlockMode('guest');
                            setFormError(null);
                          }}
                          className="font-bold text-[#D12730] hover:underline cursor-pointer"
                        >
                          {language === 'id' ? 'lanjut dengan Isi Data Diri →' : 'continue with Guest Form →'}
                        </button>
                      </p>
                    </form>
                  ) : (
                    <form onSubmit={handleUnlockSubmit} className="space-y-4">
                      <div>
                        <label className="block text-xs font-semibold text-[#1E2D4D] mb-1.5">
                          {language === 'id' ? 'Nama Lengkap' : 'Full Name'} <span className="text-[#D12730]">*</span>
                        </label>
                        <div className="relative">
                          <User className="w-4 h-4 text-[#5C6573]/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="text"
                            required
                            aria-label={language === 'id' ? 'Nama lengkap' : 'Full name'}
                            autoComplete="name"
                            value={name}
                            onChange={(e) => setName(e.target.value)}
                            placeholder="Contoh: Rian Pratama"
                            className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[#2B2B2B]/15 bg-[#FAF7F0]/50 focus:bg-white text-sm text-[#2B2B2B] placeholder-[#5C6573]/55 focus:border-[#425D9A] focus:ring-4 focus:ring-[#425D9A]/15 focus:outline-none transition-all"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#1E2D4D] mb-1.5">
                          {language === 'id' ? 'Nomor WhatsApp / HP' : 'WhatsApp Number'} <span className="text-[#D12730]">*</span>
                        </label>
                        <div className="relative">
                          <Phone className="w-4 h-4 text-[#5C6573]/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="tel"
                            required
                            aria-label={language === 'id' ? 'Nomor WhatsApp' : 'WhatsApp number'}
                            autoComplete="tel"
                            inputMode="tel"
                            value={phone}
                            onChange={(e) => handlePhoneChange(e.target.value)}
                            placeholder="0812-3456-7890"
                            className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[#2B2B2B]/15 bg-[#FAF7F0]/50 focus:bg-white text-sm text-[#2B2B2B] placeholder-[#5C6573]/55 focus:border-[#425D9A] focus:ring-4 focus:ring-[#425D9A]/15 focus:outline-none transition-all"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#1E2D4D] mb-1.5">
                          {language === 'id' ? 'Alamat Email' : 'Email Address'} <span className="text-[#D12730]">*</span>
                        </label>
                        <div className="relative">
                          <Mail className="w-4 h-4 text-[#5C6573]/70 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                          <input
                            type="email"
                            required
                            aria-label={language === 'id' ? 'Alamat email' : 'Email address'}
                            autoComplete="email"
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="nama@email.com"
                            className="w-full h-11 pl-10 pr-3.5 rounded-xl border border-[#2B2B2B]/15 bg-[#FAF7F0]/50 focus:bg-white text-sm text-[#2B2B2B] placeholder-[#5C6573]/55 focus:border-[#425D9A] focus:ring-4 focus:ring-[#425D9A]/15 focus:outline-none transition-all"
                          />
                        </div>
                      </div>

                      <div>
                        <label className="block text-xs font-semibold text-[#1E2D4D] mb-1.5">
                          {language === 'id' ? 'Jenis Kelamin' : 'Gender'} <span className="text-[#D12730]">*</span>
                        </label>
                        <div className="grid grid-cols-2 gap-3">
                          {(['Laki-laki', 'Perempuan'] as const).map((opt) => (
                            <button
                              key={opt}
                              type="button"
                              onClick={() => setGender(opt)}
                              aria-pressed={gender === opt}
                              className={`h-11 px-3 rounded-xl border text-sm font-semibold flex items-center justify-center gap-2 transition-colors cursor-pointer ${
                                gender === opt
                                  ? 'bg-[#425D9A] text-white border-[#425D9A]'
                                  : 'bg-white text-[#2B2B2B] border-[#2B2B2B]/14 hover:bg-[#FAF7F0]'
                              }`}
                            >
                              <span>{opt}</span>
                              {gender === opt && <Check className="w-4 h-4 text-[#FFD100]" />}
                            </button>
                          ))}
                        </div>
                      </div>

                      <div className="pt-2">
                        <button
                          type="submit"
                          disabled={submitting}
                          className="w-full h-12 px-5 rounded-xl bg-[#D12730] hover:bg-[#B81F28] text-white text-sm font-bold shadow-[0_8px_18px_-8px_rgba(209,39,48,0.5)] transition-colors flex items-center justify-center gap-2 disabled:opacity-50 cursor-pointer"
                        >
                          {submitting ? (
                            <>
                              <RefreshCw className="w-4 h-4 animate-spin" />
                              <span>Menyimpan data…</span>
                            </>
                          ) : (
                            <>
                              <span>{language === 'id' ? 'Buka Foto & Unduhan' : 'Open Photos & Downloads'}</span>
                              <ArrowRight className="w-4 h-4" />
                            </>
                          )}
                        </button>
                      </div>
                    </form>
                  )}
                </div>
              )}
            </div>
          </div>
        )}

        {/* Event Gallery Invitation */}
        {event && (
          <div className="bg-white border border-[#2B2B2B]/10 rounded-2xl p-5 sm:p-6 shadow-2xs flex flex-col sm:flex-row items-center justify-between gap-4">
            <div className="flex items-center gap-3.5">
              <div className="w-11 h-11 rounded-xl bg-[#425D9A]/10 text-[#425D9A] flex items-center justify-center shrink-0">
                <Sparkles className="w-5 h-5" />
              </div>
              <div>
                <h4 className="font-display text-sm sm:text-base font-bold text-[#1E2D4D]">
                  {language === 'id' ? 'Ingin mencari foto Anda lainnya di seluruh event ini?' : 'Find more of your photos across this event?'}
                </h4>
                <p className="text-xs text-[#5C6573] mt-0.5">
                  {language === 'id'
                    ? 'Gunakan fitur pencarian wajah dengan swafoto singkat untuk menemukan semua momen Anda.'
                    : 'Use face search with a quick selfie to discover all your event memories.'}
                </p>
              </div>
            </div>

            <Link
              href={`/events/${event.slug}`}
              className="w-full sm:w-auto px-5 py-2.5 rounded-xl bg-[#425D9A] hover:bg-[#354C82] text-white text-xs sm:text-sm font-semibold transition-colors flex items-center justify-center gap-1.5 shrink-0"
            >
              <span>{language === 'id' ? 'Buka Galeri Acara' : 'Open Event Gallery'}</span>
              <ArrowRight className="w-4 h-4" />
            </Link>
          </div>
        )}
      </main>
    </div>
  );
}

export default function BoothClaimPortalPage({
  params,
}: {
  params?: Promise<{ token: string }> | { token: string };
}) {
  const routeParams = useParams();
  let token = (
    typeof routeParams?.token === 'string'
      ? routeParams.token
      : Array.isArray(routeParams?.token)
      ? routeParams.token[0]
      : ''
  ).trim();

  if (!token && params) {
    if (typeof (params as any).then === 'function') {
      const resolved = use(params as Promise<{ token: string }>);
      token = (resolved?.token || '').trim();
    } else if ((params as any)?.token) {
      token = ((params as any).token || '').trim();
    }
  }

  return (
    <Suspense
      fallback={
        <StudioLoader
          variant="fullscreen"
          label="Memuat galeri foto Anda…"
          caption="Menghubungkan ke sesi photobooth"
        />
      }
    >
      <ClaimPortalContent token={token} />
    </Suspense>
  );
}
