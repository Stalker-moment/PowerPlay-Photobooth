import express, { Request, Response } from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { Prisma } from '@prisma/client';
import { prisma } from '../prisma.js';
import { authMiddleware, optionalAuth, AuthRequest, requireRole } from '../middleware/auth.js';
import { sendPhotoboothMemoriesEmail } from '../services/mailer.js';
import { CLIENT_VAULT_URL, DOKU_MODE } from '../config.js';
import { dokuReady } from '../services/doku.js';
import { midtransReady } from '../services/midtrans.js';
import terminalRoutes from './terminal.js';
import { issuePaymentTicket, hasRequiredBoothPayment, activeDefaultGateway, setActiveOperatorPin } from '../services/boothPaymentAccess.js';
import {
  initSessionDirectories,
  saveSessionFilesToDisk,
  createBoothSessionClaimRecord,
  reserveBoothSessionClaimRecord,
  getSessionStoragePaths,
  streamSessionZipArchive,
  isValidPhoneNumber,
  isValidEmail,
  isValidGender,
  transcodeToIosMp4,
  generateBoomerangMp4,
  FinalizeSessionInput,
} from '../services/boothSessionService.js';
import {
  buildPublicGallerySummary,
  PublicPreset,
  PublicSyncMode,
  resolveSessionAvailableAssets,
  syncSessionPublicVisibility,
} from '../services/boothPublicGalleryService.js';

function toIosVideoFilename(filename: string): string {
  const base = path.basename(filename);
  if (base.endsWith('_ios.mp4')) return base;
  return base.replace(/\.(webm|mp4)$/i, '_ios.mp4');
}

const router = express.Router();
router.use('/terminal', terminalRoutes);

// Rate limiting map for token resolve / unlock (allows venue Wi-Fi polling every 3s across multiple phones)
const resolveThrottle = new Map<string, { count: number; resetAt: number }>();

function checkResolveRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = resolveThrottle.get(ip);
  if (!entry || now > entry.resetAt) {
    resolveThrottle.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 300) {
    return false;
  }
  entry.count += 1;
  return true;
}

type UploadStage = 'queued' | 'uploading' | 'processing' | 'failed';
interface UploadProgressEntry {
  progress: number;
  stage: UploadStage;
  error?: string | null;
  updatedAt: number;
}
const UPLOAD_PROGRESS_TTL_MS = 15 * 60 * 1000;
const boothUploadProgressMap = new Map<string, UploadProgressEntry>();

function setUploadProgressEntry(sessionId: string, entry: Omit<UploadProgressEntry, 'updatedAt'>) {
  const now = Date.now();
  if (boothUploadProgressMap.size > 500) {
    for (const [k, v] of boothUploadProgressMap.entries()) {
      if (now - v.updatedAt > UPLOAD_PROGRESS_TTL_MS) boothUploadProgressMap.delete(k);
    }
  }
  boothUploadProgressMap.set(sessionId, {
    progress: Math.max(0, Math.min(99, Math.round(entry.progress))),
    stage: entry.stage,
    error: entry.error ? String(entry.error).slice(0, 180) : null,
    updatedAt: now,
  });
}

function getUploadProgressSnapshot(sessionId: string | undefined, isMediaReady: boolean) {
  if (isMediaReady) {
    return { uploadProgress: 100, uploadStage: 'completed' as const, uploadError: null as string | null };
  }
  if (!sessionId) {
    return { uploadProgress: 0, uploadStage: 'uploading' as const, uploadError: null as string | null };
  }
  const entry = boothUploadProgressMap.get(sessionId);
  if (!entry || Date.now() - entry.updatedAt > UPLOAD_PROGRESS_TTL_MS) {
    if (entry) boothUploadProgressMap.delete(sessionId);
    return { uploadProgress: 0, uploadStage: 'queued' as const, uploadError: null as string | null };
  }
  return { uploadProgress: entry.progress, uploadStage: entry.stage, uploadError: entry.error || null };
}

async function resolveOrCreateEvent(eventId?: string, eventSlug?: string, reqUser?: { userId: string; role: string }) {
  if (eventId || eventSlug) {
    const event = await prisma.event.findFirst({
      where: {
        ...(eventId ? { id: eventId } : { slug: eventSlug }),
      },
    });
    if (event) {
      if (event.isPublic && event.accessMode === 'PUBLIC') {
        return { event, allowed: true };
      }
      // If private or unlisted event, only event owner or admin can run booth session
      if (reqUser && (event.organizerId === reqUser.userId || reqUser.role === 'ADMIN')) {
        return { event, allowed: true };
      }
      return { event, allowed: false };
    }
  }

  // Public booth fallback: Always prioritize official powerplay-3 event
  let fallback = await prisma.event.findFirst({
    where: { slug: { in: ['powerplay-3', 'powerplay-photobooth'] } },
  });

  if (!fallback) {
    const admin = await prisma.user.findFirst({ where: { role: 'ADMIN' } });
    fallback = await prisma.event.create({
      data: {
        title: 'PowerPlay 3.0 — Galeri Acara',
        slug: 'powerplay-3',
        description: 'Dokumentasi resmi acara PowerPlay 3.0 Teknik Elektro UNS 2026.',
        location: 'Teknik Elektro UNS',
        date: new Date(),
        isPublic: true,
        accessMode: 'PUBLIC',
        organizerId: admin ? admin.id : undefined,
      } as any,
    });
  }

  return { event: fallback, allowed: true };
}

// 1. START BOOTH SESSION
router.post('/session/start', optionalAuth, async (req: AuthRequest, res: Response) => {
  const { eventSlug, eventId, mode = 'MODEL_1' } = req.body;

  try {
    const { event, allowed } = await resolveOrCreateEvent(eventId, eventSlug, req.user);
    if (!event) return res.status(404).json({ error: 'Acara booth belum tersedia. Hubungi panitia.' });
    if (!allowed) return res.status(403).json({ error: 'Akses ditolak: Anda tidak memiliki izin untuk memulai sesi pada acara privat ini.' });

    const resolvedSlug = event.slug;
    const resolvedEventId = event ? event.id : null;

    // Generate unique session ID: camsess_<timestamp>_<randomHex>
    const sessionId = `camsess_${Date.now()}_${crypto.randomBytes(24).toString('hex')}`;

    // Initialize session folders under storage/events/[slug]/sessions/[sessionId]/
    initSessionDirectories(resolvedSlug, sessionId);

    res.status(200).json({
      success: true,
      sessionId,
      paymentTicket: issuePaymentTicket(sessionId, event.id),
      eventId: resolvedEventId,
      eventSlug: resolvedSlug,
      mode,
    });
  } catch (err: any) {
    console.error('Error starting booth session:', err);
    res.status(500).json({ error: err.message });
  }
});

// 1b. FAST CLAIM RESERVATION (<50ms for instant QR code & weak-signal tolerance)
router.post('/session/reserve-claim', optionalAuth, async (req: AuthRequest, res: Response) => {
  const {
    eventId,
    eventSlug,
    sessionId,
    mode = 'MODEL_1',
    layout = '4-cut',
    style = 'signature',
    filterType = 'normal',
  } = req.body;

  try {
    if (typeof sessionId !== 'string' || !/^camsess_[0-9]+_[a-f0-9]{48}$/.test(sessionId)) {
      return res.status(400).json({ error: 'sessionId is required.' });
    }

    const { event, allowed } = await resolveOrCreateEvent(eventId, eventSlug, req.user);
    if (!event) return res.status(404).json({ error: 'Event not found.' });
    if (!allowed) return res.status(403).json({ error: 'Akses ditolak.' });
    if (!await hasRequiredBoothPayment(sessionId, event.id)) return res.status(402).json({ error: 'Selesaikan pembayaran sesi ini sebelum menyimpan foto.' });

    const reserved = await reserveBoothSessionClaimRecord({
      eventId: event.id,
      eventSlug: event.slug,
      sessionId,
      mode,
      layout,
      style,
      filterType,
    });

    res.status(200).json({
      success: true,
      sessionId,
      eventId: event.id,
      eventSlug: event.slug,
      ...reserved,
    });
  } catch (err: any) {
    console.error('Error reserving booth claim:', err);
    res.status(500).json({ error: err.message });
  }
});

// 1c. REPORT BACKGROUND UPLOAD PROGRESS (lightweight in-memory tracker for mobile claim portal)
router.post('/session/upload-progress', optionalAuth, async (req: AuthRequest, res: Response) => {
  const { sessionId, progress, stage, error } = req.body || {};
  if (typeof sessionId !== 'string' || !/^camsess_[0-9]+_[a-f0-9]{48}$/.test(sessionId)) {
    return res.status(400).json({ error: 'Invalid sessionId.' });
  }
  const allowedStages: UploadStage[] = ['queued', 'uploading', 'processing', 'failed'];
  const normalizedStage: UploadStage = allowedStages.includes(stage) ? stage : 'uploading';
  const numericProgress = typeof progress === 'number' && Number.isFinite(progress) ? progress : 0;

  try {
    const existingClaim = await prisma.sessionClaim.findFirst({
      where: { metadata: { path: ['sessionId'], equals: sessionId } },
      select: { id: true, metadata: true },
    });
    if (!existingClaim) {
      return res.status(404).json({ error: 'Session not found.' });
    }
    const meta = (existingClaim.metadata as any) || {};
    if (meta.uploadStatus === 'COMPLETED') {
      boothUploadProgressMap.delete(sessionId);
      return res.status(200).json({ success: true, uploadProgress: 100, uploadStage: 'completed' });
    }
    setUploadProgressEntry(sessionId, {
      progress: numericProgress,
      stage: normalizedStage,
      error: normalizedStage === 'failed' ? String(error || 'Unggahan terganggu') : null,
    });
    return res.status(200).json({ success: true });
  } catch (err: any) {
    console.warn('Error updating upload progress:', err?.message || err);
    return res.status(500).json({ error: 'Failed to update progress.' });
  }
});

// 2. FINALIZE BOOTH SESSION & GENERATE QR CLAIM TOKEN
router.post('/session/finalize', optionalAuth, async (req: AuthRequest, res: Response) => {
  const {
    eventId,
    eventSlug,
    sessionId,
    mode = 'MODEL_1',
    layout = '4-cut',
    style = 'signature',
    filterType,
    finalStripBase64,
    originalStripBase64,
    finalGifBase64,
    originalGifBase64,
    finalWebmBase64,
    originalWebmBase64,
    rawTakes = [],
  }: FinalizeSessionInput = req.body;

  try {
    if (typeof sessionId !== 'string' || !/^camsess_[0-9]+_[a-f0-9]{48}$/.test(sessionId)) {
      return res.status(400).json({ error: 'sessionId is required.' });
    }
    if (!finalStripBase64 || typeof finalStripBase64 !== 'string') {
      return res.status(400).json({ error: 'finalStripBase64 is required.' });
    }

    // Upload Budget Verification (Max limits to prevent memory exhaustion, supporting dual HD assets)
    const MAX_STRIP_SIZE = 50 * 1024 * 1024; // 50MB base64
    const MAX_ANIMATED_SIZE = 60 * 1024 * 1024; // 60MB base64
    const MAX_RAW_TAKES = 20;

    if (finalStripBase64.length > MAX_STRIP_SIZE) {
      return res.status(413).json({ error: 'Ukuran foto final melebihi batas kuota (maksimum 50MB).' });
    }
    if (finalGifBase64 && finalGifBase64.length > MAX_ANIMATED_SIZE) {
      return res.status(413).json({ error: 'Ukuran animasi GIF melebihi batas kuota (maksimum 60MB).' });
    }
    if (finalWebmBase64 && finalWebmBase64.length > MAX_ANIMATED_SIZE) {
      return res.status(413).json({ error: 'Ukuran video WebM melebihi batas kuota (maksimum 60MB).' });
    }
    if (Array.isArray(rawTakes) && rawTakes.length > MAX_RAW_TAKES) {
      return res.status(413).json({ error: `Jumlah foto mentah melebihi batas maksimum (${MAX_RAW_TAKES} foto).` });
    }

    // File Signature & Format Validation
    if (!finalStripBase64.startsWith('data:image/png;base64,') && !finalStripBase64.startsWith('iVBORw0KGgo')) {
      return res.status(400).json({ error: 'Format berkas foto strip harus berupa PNG yang valid.' });
    }
    let sanitizedGifBase64 = finalGifBase64;
    if (sanitizedGifBase64 && !sanitizedGifBase64.startsWith('data:image/gif;base64,') && !sanitizedGifBase64.startsWith('R0lGOD')) {
      console.warn('[booth] Malformed or non-base64 GIF payload ignored during finalize:', sanitizedGifBase64.slice(0, 30));
      sanitizedGifBase64 = undefined;
    }
    let sanitizedOrigGifBase64 = originalGifBase64;
    if (sanitizedOrigGifBase64 && !sanitizedOrigGifBase64.startsWith('data:image/gif;base64,') && !sanitizedOrigGifBase64.startsWith('R0lGOD')) {
      sanitizedOrigGifBase64 = undefined;
    }
    let sanitizedWebmBase64 = finalWebmBase64;
    if (sanitizedWebmBase64) {
      const isVideoData = sanitizedWebmBase64.startsWith('data:video/');
      const isRawBase64 = /^[A-Za-z0-9+/=]+$/.test(sanitizedWebmBase64.slice(0, 100));
      if ((!isVideoData && !isRawBase64) || sanitizedWebmBase64.length < 500) {
        console.warn('[booth] Empty or invalid video payload ignored during finalize (length:', sanitizedWebmBase64.length, ')');
        sanitizedWebmBase64 = undefined;
      }
    }
    let sanitizedOrigWebmBase64 = originalWebmBase64;
    if (sanitizedOrigWebmBase64) {
      const isVideoData = sanitizedOrigWebmBase64.startsWith('data:video/');
      const isRawBase64 = /^[A-Za-z0-9+/=]+$/.test(sanitizedOrigWebmBase64.slice(0, 100));
      if ((!isVideoData && !isRawBase64) || sanitizedOrigWebmBase64.length < 500) {
        sanitizedOrigWebmBase64 = undefined;
      }
    }

    const { event, allowed } = await resolveOrCreateEvent(eventId, eventSlug, req.user);
    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }
    if (!allowed) {
      return res.status(403).json({ error: 'Akses ditolak: Anda tidak memiliki izin untuk menyimpan sesi pada acara ini.' });
    }

    if (!await hasRequiredBoothPayment(sessionId, event.id)) return res.status(402).json({ error: 'Selesaikan pembayaran sesi ini sebelum menyimpan foto.' });
    const paths = initSessionDirectories(event.slug, sessionId);

    // Check if session was already finalized (idempotent retry)
    const existingClaim = await prisma.sessionClaim.findFirst({
      where: {
        metadata: {
          path: ['sessionId'],
          equals: sessionId,
        },
      },
      include: { event: true },
    });

    if (existingClaim && fs.existsSync(path.join(paths.finalDir, 'strip.png'))) {
      const meta = (existingClaim.metadata as any) || {};
      const claimToken = meta.claimToken || sessionId;
      return res.status(409).json({
        error: 'Sesi photobooth ini sudah disimpan sebelumnya.',
        sessionId,
        eventSlug: event.slug,
        claimId: existingClaim.id,
        claimToken,
        claimUrl: `/c/${claimToken}`,
        qrCodeData: `/c/${claimToken}`,
        expiresAt: existingClaim.expiresAt,
        files: meta.files || {},
      });
    }

    // Save all assets to disk (body fully received; server now writes files & transcodes iOS MP4/boomerang)
    setUploadProgressEntry(sessionId, { progress: 82, stage: 'processing', error: null });
    const savedFiles = await saveSessionFilesToDisk(
      {
        eventId: event.id,
        eventSlug: event.slug,
        sessionId,
        mode,
        layout,
        style,
        finalStripBase64,
        originalStripBase64,
        finalGifBase64: sanitizedGifBase64,
        originalGifBase64: sanitizedOrigGifBase64,
        finalWebmBase64: sanitizedWebmBase64,
        originalWebmBase64: sanitizedOrigWebmBase64,
        rawTakes,
      },
      paths
    );

    // Generate cryptographic claim token & create record in DB (or update reserved claim)
    let claimResult;
    if (existingClaim) {
      const meta = (existingClaim.metadata as any) || {};
      const updatedMeta = {
        ...meta,
        files: savedFiles,
        uploadStatus: 'COMPLETED',
        completedAt: new Date().toISOString(),
      };
      await prisma.sessionClaim.update({
        where: { id: existingClaim.id },
        data: { metadata: updatedMeta },
      });
      const claimToken = meta.claimToken || sessionId;
      claimResult = {
        claimId: existingClaim.id,
        claimToken,
        claimUrl: `/c/${claimToken}`,
        qrCodeData: `/c/${claimToken}`,
        expiresAt: existingClaim.expiresAt,
      };
    } else {
      claimResult = await createBoothSessionClaimRecord({
        eventId: event.id,
        eventSlug: event.slug,
        sessionId,
        mode,
        layout,
        style,
        filterType,
        files: savedFiles,
      });
    }

    boothUploadProgressMap.delete(sessionId);

    res.status(200).json({
      success: true,
      sessionId,
      eventSlug: event.slug,
      claimId: claimResult.claimId,
      claimToken: claimResult.claimToken,
      claimUrl: claimResult.claimUrl,
      qrCodeData: claimResult.qrCodeData,
      expiresAt: claimResult.expiresAt,
      files: savedFiles,
      uploadStatus: 'COMPLETED',
    });
  } catch (err: any) {
    if (typeof sessionId === 'string' && /^camsess_[0-9]+_[a-f0-9]{48}$/.test(sessionId)) {
      setUploadProgressEntry(sessionId, {
        progress: 0,
        stage: 'failed',
        error: err?.message || 'Gagal memproses media di server.',
      });
    }
    console.error('Error finalizing booth session:', err);
    res.status(500).json({ error: err.message });
  }
});

async function findClaimByTokenOrSession(token: string, include: any = { event: true }): Promise<any> {
  const tokenClean = token.trim();
  const tokenHash = crypto.createHash('sha256').update(tokenClean).digest('hex');

  let claim = await prisma.sessionClaim.findUnique({
    where: { tokenHash },
    include,
  });

  if (!claim && tokenClean.startsWith('camsess_')) {
    claim = await prisma.sessionClaim.findFirst({
      where: {
        metadata: {
          path: ['sessionId'],
          equals: tokenClean,
        },
      },
      include,
    });
  }

  return claim;
}

// 3. RESOLVE BOOTH SESSION (Mobile QR scanning portal)
router.get('/session/:token', async (req: Request, res: Response) => {
  const token = req.params.token;
  const ip = req.ip || req.socket.remoteAddress || 'unknown';

  if (!checkResolveRateLimit(ip)) {
    return res.status(429).json({ error: 'Terlalu banyak permintaan. Silakan tunggu sejenak.' });
  }

  if (!token || typeof token !== 'string' || token.trim().length < 8) {
    return res.status(400).json({ error: 'Token claim tidak valid.' });
  }

  try {
    const claim = await findClaimByTokenOrSession(token, {
      event: {
        select: {
          id: true,
          slug: true,
          title: true,
          description: true,
          coverUrl: true,
          date: true,
          location: true,
        },
      },
    });

    if (!claim) {
      return res.status(404).json({ error: 'Sesi foto tidak ditemukan atau tautan salah.' });
    }

    if (claim.status === 'REVOKED') {
      return res.status(403).json({ error: 'Tautan sesi ini telah dibatalkan oleh penyelenggara.' });
    }

    if (claim.status === 'EXPIRED' || claim.expiresAt < new Date()) {
      return res.status(410).json({ error: 'Tautan sesi foto ini telah kedaluwarsa.' });
    }

    const metadata = (claim.metadata as any) || {};
    const isUnlocked = Boolean(metadata.isUnlocked);
    const savedFiles = metadata.files || {};
    const hasFiles = Boolean(savedFiles && Object.keys(savedFiles).length > 0);
    const uploadStatus = metadata.uploadStatus || (hasFiles ? 'COMPLETED' : 'PENDING_MEDIA');
    const isMediaReady = uploadStatus === 'COMPLETED' && hasFiles;
    const progressSnap = getUploadProgressSnapshot(metadata.sessionId, isMediaReady);

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');

    // Generate direct file URLs
    const rawStills = Array.isArray(savedFiles.rawStills)
      ? savedFiles.rawStills.map((f: string) => `/api/booth/session/${token}/file/raw/${f}`)
      : [];
    const rawStillsFiltered = Array.isArray(savedFiles.rawStillsFiltered)
      ? savedFiles.rawStillsFiltered.map((f: string) => `/api/booth/session/${token}/file/raw/${f}`)
      : [];
    const rawVideos = Array.isArray(savedFiles.rawVideos)
      ? savedFiles.rawVideos.map((f: string) => `/api/booth/session/${token}/file/raw/${toIosVideoFilename(f)}`)
      : [];
    const rawVideosFiltered = Array.isArray(savedFiles.rawVideosFiltered)
      ? savedFiles.rawVideosFiltered.map((f: string) => `/api/booth/session/${token}/file/raw/${toIosVideoFilename(f)}`)
      : [];

    const storedPubAssets = metadata?.publicGallery?.assets;
    const assetMediaIds: Record<string, number> = {};
    if (storedPubAssets && typeof storedPubAssets === 'object') {
      const candIds = Object.values(storedPubAssets)
        .map((e: any) => Number(e?.mediaId))
        .filter((n) => Number.isInteger(n) && n > 0);
      if (candIds.length > 0) {
        const liveRows = await prisma.media.findMany({ where: { id: { in: candIds } }, select: { id: true } });
        const liveSet = new Set(liveRows.map((r) => r.id));
        for (const [k, entry] of Object.entries(storedPubAssets)) {
          const mid = Number((entry as any)?.mediaId);
          if (liveSet.has(mid)) assetMediaIds[k] = mid;
        }
      }
    }

    // Reveal asset links only after participant registration.
    res.json({
      success: true,
      isUnlocked,
      uploadStatus,
      isMediaReady,
      uploadProgress: progressSnap.uploadProgress,
      uploadStage: progressSnap.uploadStage,
      uploadError: progressSnap.uploadError,
      registeredAt: metadata.registeredAt || claim.createdAt?.toISOString?.() || null,
      event: claim.event,
      sessionId: metadata.sessionId,
      metadata: {
        mode: metadata.mode,
        layout: metadata.layout,
        style: metadata.style,
        filterType: metadata.filterType || 'normal',
        uploadStatus,
      },
      assetMediaIds,
      // Participant contact details are available only to authorized event staff.
      unlockedAt: metadata.unlockedAt,
      files: (isUnlocked && isMediaReady) ? {
        stripUrl: `/api/booth/session/${token}/file/final/strip.png`,
        originalStripUrl: savedFiles.originalStrip ? `/api/booth/session/${token}/file/final/${savedFiles.originalStrip}` : null,
        gifUrl: savedFiles.finalGif ? `/api/booth/session/${token}/file/final/strip.gif` : null,
        originalGifUrl: savedFiles.originalGif ? `/api/booth/session/${token}/file/final/${savedFiles.originalGif}` : null,
        webmUrl: savedFiles.finalWebm ? `/api/booth/session/${token}/file/final/strip_ios.mp4` : null,
        originalWebmUrl: savedFiles.originalWebm ? `/api/booth/session/${token}/file/final/strip_original_ios.mp4` : null,
        boomerangUrl: savedFiles.finalWebm ? `/api/booth/session/${token}/file/final/strip_boomerang.mp4` : null,
        originalBoomerangUrl: savedFiles.originalWebm ? `/api/booth/session/${token}/file/final/strip_original_boomerang.mp4` : null,
        rawStills,
        rawStillsFiltered,
        rawVideos,
        rawVideosFiltered,
      } : undefined,
      downloadAllUrl: (isUnlocked && isMediaReady) ? `/api/booth/session/${token}/download-all` : undefined,
      message: !isUnlocked
        ? 'Isi data diri terlebih dahulu untuk membuka foto sesi Anda.'
        : isMediaReady
        ? 'Data diri telah terdaftar. Selamat mengunduh semua berkas!'
        : 'Data diri telah terdaftar! Sedang mengunggah media resolusi tinggi dari bilik foto venue...',
    });
  } catch (err: any) {
    console.error('Error resolving session claim:', err);
    res.status(500).json({ error: err.message });
  }
});

// 4. UNLOCK BOOTH SESSION (Authenticated Account 1-Click Unlock OR Guest Lead Capture)
router.post('/session/:token/unlock', optionalAuth, async (req: AuthRequest, res: Response) => {
  const token = req.params.token;
  const { name, phone, email, gender, useAccount } = req.body || {};

  if (!token || typeof token !== 'string') {
    return res.status(400).json({ error: 'Token claim tidak valid.' });
  }

  try {
    let leadName = '';
    let leadPhone = '';
    let leadEmail = '';
    let leadGender = '';
    let claimedByUserId: string | null = null;
    let viaAccount = false;

    if (req.user?.userId && (useAccount === true || (!name && !phone && !email))) {
      // Zero-form unlock directly via logged-in PowerPlay/Photobooth account!
      const authUser = await prisma.user.findUnique({
        where: { id: req.user.userId },
        select: { id: true, name: true, email: true, phoneNumber: true, gender: true },
      });
      if (!authUser) {
        return res.status(401).json({ error: 'Sesi akun tidak valid. Silakan masuk ulang.' });
      }
      leadName = authUser.name || authUser.email.split('@')[0];
      leadEmail = authUser.email.toLowerCase();
      leadPhone = authUser.phoneNumber || '-';
      leadGender =
        authUser.gender === 'FEMALE' || authUser.gender === 'Perempuan'
          ? 'Perempuan'
          : authUser.gender === 'MALE' || authUser.gender === 'Laki-laki'
          ? 'Laki-laki'
          : 'Akun PowerPlay';
      claimedByUserId = authUser.id;
      viaAccount = true;
    } else {
      // Guest unlock: validate form fields
      if (!name || typeof name !== 'string' || name.trim().length < 2) {
        return res.status(400).json({ error: 'Nama lengkap wajib diisi minimal 2 karakter.' });
      }
      if (!isValidPhoneNumber(phone)) {
        return res.status(400).json({ error: 'Nomor HP/WhatsApp tidak valid. Masukkan format yang benar (misal: 08123456789).' });
      }
      if (!isValidEmail(email)) {
        return res.status(400).json({ error: 'Alamat email tidak valid.' });
      }
      if (!isValidGender(gender)) {
        return res.status(400).json({ error: 'Pilih jenis kelamin yang valid (Laki-laki / Perempuan).' });
      }
      leadName = name.trim();
      leadPhone = phone.trim();
      leadEmail = email.trim().toLowerCase();
      leadGender = gender.trim();
      if (req.user?.userId) claimedByUserId = req.user.userId;
    }

    const claim = await findClaimByTokenOrSession(token, { event: true });

    if (!claim) {
      return res.status(404).json({ error: 'Sesi foto tidak ditemukan.' });
    }

    if (claim.status === 'REVOKED' || claim.status === 'EXPIRED' || claim.expiresAt <= new Date()) {
      return res.status(400).json({ error: 'Tautan sesi ini sudah tidak berlaku.' });
    }

    const currentMeta = (claim.metadata as any) || {};
    const nowIso = new Date().toISOString();
    const leadData = {
      name: leadName,
      phone: leadPhone,
      email: leadEmail,
      gender: leadGender,
      viaAccount,
      userId: claimedByUserId,
      submittedAt: nowIso,
      consentVersion: '2026.1',
      consentTimestamp: nowIso,
    };

    const updatedMetadata = {
      ...currentMeta,
      isUnlocked: true,
      unlockedAt: nowIso,
      lead: leadData,
    };

    await prisma.sessionClaim.update({
      where: { id: claim.id },
      data: {
        metadata: updatedMetadata,
        ...(claimedByUserId ? { claimedByUserId, claimedAt: new Date() } : {}),
      },
    });

    // Send digital memories email to attendee
    if (leadData.email) {
      const vaultBase = CLIENT_VAULT_URL || 'http://localhost:3000';
      sendPhotoboothMemoriesEmail({
        to: leadData.email,
        eventTitle: claim.event?.title || 'CAM. PowerPlay 3.0 Photobooth',
        claimUrl: `${vaultBase}/c/${token}`,
        sessionId: claim.id,
      }).catch((emailErr) => console.error('[Lead Claim Email Error]:', emailErr.message));
    }

    const savedFiles = currentMeta.files || {};
    const rawStills = Array.isArray(savedFiles.rawStills)
      ? savedFiles.rawStills.map((f: string) => `/api/booth/session/${token}/file/raw/${f}`)
      : [];
    const rawStillsFiltered = Array.isArray(savedFiles.rawStillsFiltered)
      ? savedFiles.rawStillsFiltered.map((f: string) => `/api/booth/session/${token}/file/raw/${f}`)
      : [];
    const rawVideos = Array.isArray(savedFiles.rawVideos)
      ? savedFiles.rawVideos.map((f: string) => `/api/booth/session/${token}/file/raw/${toIosVideoFilename(f)}`)
      : [];
    const rawVideosFiltered = Array.isArray(savedFiles.rawVideosFiltered)
      ? savedFiles.rawVideosFiltered.map((f: string) => `/api/booth/session/${token}/file/raw/${toIosVideoFilename(f)}`)
      : [];

    const hasFiles = Boolean(savedFiles && Object.keys(savedFiles).length > 0);
    const uploadStatus = currentMeta.uploadStatus || (hasFiles ? 'COMPLETED' : 'PENDING_MEDIA');
    const isMediaReady = uploadStatus === 'COMPLETED' && hasFiles;
    const progressSnap = getUploadProgressSnapshot(currentMeta.sessionId, isMediaReady);

    res.setHeader('Cache-Control', 'no-store, no-cache, must-revalidate');
    res.json({
      success: true,
      isUnlocked: true,
      uploadStatus,
      isMediaReady,
      uploadProgress: progressSnap.uploadProgress,
      uploadStage: progressSnap.uploadStage,
      uploadError: progressSnap.uploadError,
      registeredAt: currentMeta.registeredAt || claim.createdAt?.toISOString?.() || null,
      message: viaAccount
        ? isMediaReady
          ? 'Sesi berhasil dibuka lewat akun PowerPlay! Foto Anda kini dapat diunduh.'
          : 'Sesi berhasil dibuka lewat akun PowerPlay! Sedang mengunggah media resolusi tinggi dari bilik foto venue...'
        : isMediaReady
          ? 'Data diri berhasil disimpan! Foto Anda kini dapat diunduh.'
          : 'Data diri berhasil disimpan! Sedang mengunggah media resolusi tinggi dari bilik foto venue...',
      lead: leadData,
      metadata: {
        mode: currentMeta.mode,
        layout: currentMeta.layout,
        style: currentMeta.style,
        filterType: currentMeta.filterType || 'normal',
        uploadStatus,
      },
      files: isMediaReady ? {
        stripUrl: `/api/booth/session/${token}/file/final/strip.png`,
        originalStripUrl: savedFiles.originalStrip ? `/api/booth/session/${token}/file/final/${savedFiles.originalStrip}` : null,
        gifUrl: savedFiles.finalGif ? `/api/booth/session/${token}/file/final/strip.gif` : null,
        originalGifUrl: savedFiles.originalGif ? `/api/booth/session/${token}/file/final/${savedFiles.originalGif}` : null,
        webmUrl: savedFiles.finalWebm ? `/api/booth/session/${token}/file/final/strip_ios.mp4` : null,
        originalWebmUrl: savedFiles.originalWebm ? `/api/booth/session/${token}/file/final/strip_original_ios.mp4` : null,
        boomerangUrl: savedFiles.finalWebm ? `/api/booth/session/${token}/file/final/strip_boomerang.mp4` : null,
        originalBoomerangUrl: savedFiles.originalWebm ? `/api/booth/session/${token}/file/final/strip_original_boomerang.mp4` : null,
        rawStills,
        rawStillsFiltered,
        rawVideos,
        rawVideosFiltered,
      } : undefined,
      downloadAllUrl: isMediaReady ? `/api/booth/session/${token}/download-all` : undefined,
    });
  } catch (err: any) {
    console.error('Error unlocking booth session:', err);
    res.status(500).json({ error: 'Gagal membuka sesi foto. Silakan coba lagi.' });
  }
});

// 4b. SEND SOFT-FILE LINK TO PARTICIPANT EMAIL (Unlocked session convenience)
router.post('/session/:token/send-email', async (req: Request, res: Response) => {
  const token = String(req.params.token || '').trim();
  const email = String(req.body?.email || '').trim().toLowerCase();

  if (!token) {
    return res.status(400).json({ error: 'Token sesi tidak valid.' });
  }
  if (!isValidEmail(email)) {
    return res.status(400).json({ error: 'Alamat email tidak valid.' });
  }

  try {
    const claim = await findClaimByTokenOrSession(token, { event: true });

    if (!claim) {
      return res.status(404).json({ error: 'Sesi photobooth tidak ditemukan.' });
    }
    if (claim.status === 'REVOKED' || claim.status === 'EXPIRED' || claim.expiresAt <= new Date()) {
      return res.status(410).json({ error: 'Masa berlaku tautan foto telah berakhir.' });
    }

    const vaultBase = (CLIENT_VAULT_URL || 'http://localhost:3001').replace(/\/$/, '');
    await sendPhotoboothMemoriesEmail({
      to: email,
      eventTitle: claim.event?.title || 'CAM. PowerPlay 3.0 Photobooth',
      claimUrl: `${vaultBase}/c/${token}`,
      sessionId: claim.id,
    });

    res.json({
      success: true,
      message: `Tautan galeri berhasil dikirim ke ${email}.`,
    });
  } catch (err: any) {
    console.error('[Send Session Email Error]:', err);
    res.status(500).json({ error: err?.message || 'Gagal mengirim tautan ke email.' });
  }
});

// 5. STREAM INDIVIDUAL SESSION FILE (Gated behind isUnlocked)
router.options('/session/:token/file/:folder/:filename', (_req: Request, res: Response) => {
  res.setHeader('Access-Control-Allow-Origin', '*');
  res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
  res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range');
  res.status(204).end();
});
router.get('/session/:token/file/:folder/:filename', optionalAuth, async (req: AuthRequest, res: Response) => {
  const { token, folder, filename } = req.params;

  if (folder !== 'raw' && folder !== 'final') {
    return res.status(400).json({ error: 'Invalid folder.' });
  }

  try {
    const claim = await findClaimByTokenOrSession(token, { event: true });

    if (!claim) {
      return res.status(404).json({ error: 'Session not found.' });
    }

    const metadata = (claim.metadata as any) || {};

    if (claim.status === 'REVOKED' || claim.status === 'EXPIRED' || claim.expiresAt <= new Date()) {
      return res.status(410).json({ error: 'Tautan sesi sudah tidak berlaku.' });
    }
    const isStaff = req.user && ['ADMIN', 'ORGANIZER'].includes(req.user.role || '');
    if (!metadata.isUnlocked && !isStaff) {
      return res.status(403).json({ error: 'Isi data diri terlebih dahulu untuk membuka foto.' });
    }
    if (filename !== path.basename(filename) || !/^[a-zA-Z0-9_.-]+$/.test(filename)) {
      return res.status(400).json({ error: 'Nama berkas tidak valid.' });
    }
    const validExtensions = ['.png', '.jpg', '.jpeg', '.webp', '.gif', '.webm', '.mp4', '.json'];
    const ext = path.extname(filename).toLowerCase();
    if (!validExtensions.includes(ext)) {
      return res.status(400).json({ error: 'Tipe berkas tidak didukung.' });
    }

    const safeFilename = path.basename(filename);
    const paths = getSessionStoragePaths(claim.event.slug, metadata.sessionId || claim.id);
    const targetDir = folder === 'raw' ? paths.rawDir : paths.finalDir;
    let targetFilePath = path.join(targetDir, safeFilename);

    // On-demand iOS H.264 MP4 & Boomerang generation (also upgrades existing sessions automatically!)
    if (!fs.existsSync(targetFilePath) && safeFilename.endsWith('_ios.mp4')) {
      const stem = safeFilename.slice(0, -'_ios.mp4'.length);
      const candidates = [`${stem}.mp4`, `${stem}.webm`].map((c) => path.join(targetDir, c));
      const src = candidates.find((c) => fs.existsSync(c));
      if (src) {
        const ok = await transcodeToIosMp4(src, targetFilePath);
        if (!ok) targetFilePath = src;
      }
    } else if (!fs.existsSync(targetFilePath) && safeFilename.endsWith('_boomerang.mp4')) {
      const stem = safeFilename.slice(0, -'_boomerang.mp4'.length);
      const candidates = [`${stem}_ios.mp4`, `${stem}.mp4`, `${stem}.webm`].map((c) => path.join(targetDir, c));
      const src = candidates.find((c) => fs.existsSync(c));
      if (src) {
        await generateBoomerangMp4(src, targetFilePath);
      }
    }

    if (!fs.existsSync(targetFilePath)) {
      return res.status(404).json({ error: 'File not found on disk.' });
    }

    // Determine MIME type
    const actualExt = path.extname(targetFilePath).toLowerCase();
    const mimeMap: Record<string, string> = {
      '.png': 'image/png',
      '.jpg': 'image/jpeg',
      '.jpeg': 'image/jpeg',
      '.webp': 'image/webp',
      '.gif': 'image/gif',
      '.webm': 'video/webm',
      '.mp4': 'video/mp4',
      '.json': 'application/json',
    };

    const stat = fs.statSync(targetFilePath);
    const fileSize = stat.size;
    const contentType = mimeMap[actualExt] || 'application/octet-stream';
    const isVideo = actualExt === '.mp4' || actualExt === '.webm';

    res.setHeader('Content-Type', contentType);
    res.setHeader('Accept-Ranges', 'bytes');
    res.setHeader('Cache-Control', isVideo ? 'private, max-age=3600' : 'private, no-store');
    res.setHeader('Vary', 'Origin');
    if (!res.getHeader('Access-Control-Allow-Origin')) {
      res.setHeader('Access-Control-Allow-Origin', '*');
    }
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range');
    res.setHeader('Access-Control-Expose-Headers', 'Content-Length, Content-Range, Accept-Ranges');
    if (req.query.download === '1' || req.query.download === 'true') {
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    } else {
      res.setHeader('Content-Disposition', `inline; filename="${safeFilename}"`);
    }

    const rangeHeader = req.headers.range;
    if (rangeHeader && fileSize > 0) {
      const m = /^bytes=(\d*)-(\d*)$/i.exec(rangeHeader.trim());
      if (!m) {
        res.setHeader('Content-Range', `bytes */${fileSize}`);
        return res.status(416).end();
      }
      const start = m[1] === '' ? Math.max(0, fileSize - Number(m[2])) : Number(m[1]);
      const end = m[2] === '' ? fileSize - 1 : Math.min(fileSize - 1, Number(m[2]));
      if (!Number.isFinite(start) || !Number.isFinite(end) || start > end || start >= fileSize) {
        res.setHeader('Content-Range', `bytes */${fileSize}`);
        return res.status(416).end();
      }
      res.status(206);
      res.setHeader('Content-Range', `bytes ${start}-${end}/${fileSize}`);
      res.setHeader('Content-Length', String(end - start + 1));
      if (req.method === 'HEAD') return res.end();
      fs.createReadStream(targetFilePath, { start, end }).pipe(res);
      return;
    }

    res.setHeader('Content-Length', String(fileSize));
    if (req.method === 'HEAD') return res.end();
    fs.createReadStream(targetFilePath).pipe(res);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 6. DOWNLOAD ALL AS STREAMING ZIP (Gated behind isUnlocked)
router.get('/session/:token/download-all', optionalAuth, async (req: AuthRequest, res: Response) => {
  const token = req.params.token;

  try {
    const claim = await findClaimByTokenOrSession(token, { event: true });

    if (!claim) {
      return res.status(404).json({ error: 'Session not found.' });
    }

    const metadata = (claim.metadata as any) || {};

    if (claim.status === 'REVOKED' || claim.status === 'EXPIRED' || claim.expiresAt <= new Date()) {
      return res.status(410).json({ error: 'Tautan sesi sudah tidak berlaku.' });
    }
    const isStaff = req.user && ['ADMIN', 'ORGANIZER'].includes(req.user.role || '');
    if (!metadata.isUnlocked && !isStaff) {
      return res.status(403).json({
        error: 'Forbidden: Silakan isi data diri Anda terlebih dahulu untuk mengunduh semua foto.',
      });
    }

    res.setHeader('Cache-Control', 'private, no-store');
    await streamSessionZipArchive(claim.event.slug, metadata.sessionId, res);
  } catch (err: any) {
    console.error('Error streaming session ZIP:', err);
    if (!res.headersSent) {
      res.status(500).json({ error: err.message });
    }
  }
});

// 7. GET EVENT LEADS & EXPORT CSV (Organizer / Admin)
router.get('/leads/:eventId', authMiddleware, async (req: AuthRequest, res: Response) => {
  const eventId = req.params.eventId;
  const format = req.query.format as string;

  try {
    const event = await prisma.event.findUnique({
      where: { id: eventId },
    });

    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    if (event.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Forbidden: You do not own this event.' });
    }

    const claims = await prisma.sessionClaim.findMany({
      where: { eventId: event.id },
      orderBy: { createdAt: 'desc' },
    });

    const leads = claims
      .map((c) => {
        const meta = (c.metadata as any) || {};
        if (!meta.lead) return null;
        return {
          claimId: c.id,
          sessionId: meta.sessionId,
          name: meta.lead.name,
          phone: meta.lead.phone,
          email: meta.lead.email,
          gender: meta.lead.gender,
          submittedAt: meta.lead.submittedAt,
          consentVersion: meta.lead.consentVersion || '2026.1',
          consentTimestamp: meta.lead.consentTimestamp || meta.lead.submittedAt,
          isUnlocked: Boolean(meta.isUnlocked),
          mode: meta.mode,
          layout: meta.layout,
          style: meta.style,
        };
      })
      .filter(Boolean);

    if (format === 'csv') {
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="leads-${event.slug}-${Date.now()}.csv"`);
      // Prepend UTF-8 BOM (\uFEFF) so Excel respects UTF-8 and Indonesian phone numbers starting with '0'
      let csv = '\uFEFFNama Lengkap,Nomor HP/WhatsApp,Email,Jenis Kelamin,Waktu Submit,Versi Persetujuan,Waktu Persetujuan,Session ID,Mode,Layout,Style\n';
      for (const lead of leads) {
        if (!lead) continue;
        const esc = (val: string) => `"${(val || '').replace(/"/g, '""')}"`;
        // Quote phone with ="0812..." format so Excel retains leading zero as text
        const phoneEsc = lead.phone ? `="""${lead.phone}"""` : '""';
        csv += `${esc(lead.name)},${phoneEsc},${esc(lead.email)},${esc(lead.gender)},${esc(lead.submittedAt)},${esc(lead.consentVersion)},${esc(lead.consentTimestamp)},${esc(lead.sessionId)},${esc(lead.mode)},${esc(lead.layout)},${esc(lead.style)}\n`;
      }
      return res.send(csv);
    }

    res.json({
      success: true,
      event: { id: event.id, title: event.title, slug: event.slug },
      totalLeads: leads.length,
      leads,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// --- ADMIN BOOTH SETTINGS & SESSION HISTORY ---

export interface BoothGlobalSettings {
  mode: 'MODEL_1' | 'MODEL_2';
  captureDuration: number;
  stylingDuration: number;
  autoBurstInterval: number;
  livePhotoDuration: number;
  defaultLayout: string;
  defaultStyle: string;
  allowedLayouts: string[] | null;
  allowedStyles: string[] | null;
  cameraAdapter: string;
  printerName: string | null;
  printerCopies: number;
  silentPrintEnabled: boolean;
  isPaid: boolean;
  price: number;
  paymentGateway: string;
  dokuMode: string;
}

function normalizeStringList(raw: unknown): string[] | null {
  if (!Array.isArray(raw)) return null;
  const cleaned = Array.from(
    new Set(
      raw
        .filter((v): v is string => typeof v === 'string')
        .map((v) => v.trim())
        .filter((v) => v.length > 0 && v.length <= 80)
    )
  ).slice(0, 60);
  return cleaned.length > 0 ? cleaned : null;
}

let activeBoothSettings: BoothGlobalSettings = {
  mode: 'MODEL_1',
  captureDuration: 60,
  stylingDuration: 120,
  autoBurstInterval: 4,
  livePhotoDuration: 5,
  defaultLayout: '4-cut',
  defaultStyle: 'signature',
  allowedLayouts: null,
  allowedStyles: null,
  cameraAdapter: 'opencv',
  printerName: null,
  printerCopies: 1,
  silentPrintEnabled: true,
  isPaid: false,
  price: 25000,
  paymentGateway: activeDefaultGateway(),
  dokuMode: DOKU_MODE,
};

async function getDurableBoothSettings(): Promise<BoothGlobalSettings> {
  try {
    const record = await prisma.boothSetting.findUnique({
      where: { id: 'default' },
    });
    if (record) {
      const allowedLayouts = normalizeStringList((record as any).allowedLayouts);
      const allowedStyles = normalizeStringList((record as any).allowedStyles);
      const defaultLayout =
        allowedLayouts && !allowedLayouts.includes(record.defaultLayout)
          ? allowedLayouts[0]
          : record.defaultLayout;
      const defaultStyle =
        allowedStyles && !allowedStyles.includes(record.defaultStyle)
          ? allowedStyles[0]
          : record.defaultStyle;
      activeBoothSettings = {
        mode: record.mode === 'MODEL_2' ? 'MODEL_2' : 'MODEL_1',
        captureDuration: record.captureDuration,
        stylingDuration: record.stylingDuration,
        autoBurstInterval: record.autoBurstInterval,
        livePhotoDuration: (record as any).livePhotoDuration || 5,
        defaultLayout,
        defaultStyle,
        allowedLayouts,
        allowedStyles,
        cameraAdapter: record.cameraAdapter,
        printerName: record.printerName,
        printerCopies: record.printerCopies,
        silentPrintEnabled: record.silentPrintEnabled,
        isPaid: Boolean(record.isPaid),
        price: record.price || 25000,
        paymentGateway: activeDefaultGateway(),
        dokuMode: DOKU_MODE,
      };
      return activeBoothSettings;
    }
    const created = await prisma.boothSetting.create({
      data: {
        id: 'default',
        mode: 'MODEL_1',
        captureDuration: 60,
        stylingDuration: 120,
        autoBurstInterval: 4,
        livePhotoDuration: 5,
        defaultLayout: '4-cut',
        defaultStyle: 'signature',
        cameraAdapter: 'opencv',
        printerName: null,
        printerCopies: 1,
        silentPrintEnabled: true,
        isPaid: false,
        price: 25000,
        paymentGateway: activeDefaultGateway(),
        dokuMode: DOKU_MODE,
      },
    });
    activeBoothSettings = {
      mode: 'MODEL_1',
      captureDuration: created.captureDuration,
      stylingDuration: created.stylingDuration,
      autoBurstInterval: created.autoBurstInterval,
      livePhotoDuration: (created as any).livePhotoDuration || 5,
      defaultLayout: created.defaultLayout,
      defaultStyle: created.defaultStyle,
      allowedLayouts: null,
      allowedStyles: null,
      cameraAdapter: created.cameraAdapter,
      printerName: created.printerName,
      printerCopies: created.printerCopies,
      silentPrintEnabled: created.silentPrintEnabled,
      isPaid: created.isPaid,
      price: created.price,
      paymentGateway: created.paymentGateway,
      dokuMode: DOKU_MODE,
    };
    return activeBoothSettings;
  } catch {
    return activeBoothSettings;
  }
}

// 8. GET ACTIVE BOOTH SETTINGS (Used by Kiosk and Admin)
router.get('/settings', async (_req: Request, res: Response) => {
  const settings = await getDurableBoothSettings();
  res.json({
    success: true,
    ...settings,
    settings,
  });
});

// 9. UPDATE ACTIVE BOOTH SETTINGS (Admin / Organizer)
router.put('/settings', authMiddleware, requireRole(['ADMIN']), async (req: Request, res: Response) => {
  const updates = req.body || {};

  if (updates.mode && updates.mode !== 'MODEL_1' && updates.mode !== 'MODEL_2') {
    return res.status(400).json({ error: 'Mode harus MODEL_1 atau MODEL_2.' });
  }

  if (updates.dokuMode !== undefined && updates.dokuMode !== DOKU_MODE) return res.status(400).json({ error: 'Mode pembayaran diatur melalui konfigurasi server.' });
  const envGateway = activeDefaultGateway();
  if (updates.isPaid === true) {
    const ready = envGateway === 'MIDTRANS' ? midtransReady() : dokuReady();
    if (!ready) {
      return res.status(503).json({ error: 'Lengkapi konfigurasi pembayaran di server sebelum mengaktifkan sesi berbayar.' });
    }
  }

  const allowed = [
    'mode',
    'activeEventSlug',
    'captureDuration',
    'stylingDuration',
    'autoBurstInterval',
    'livePhotoDuration',
    'defaultLayout',
    'defaultStyle',
    'allowedLayouts',
    'allowedStyles',
    'cameraAdapter',
    'printerName',
    'printerCopies',
    'silentPrintEnabled',
    'operatorPin',
    'isPaid',
    'price',
    'paymentGateway',
    'dokuMode',
  ];
  if (Object.keys(updates).some(key => !allowed.includes(key))) return res.status(400).json({ error: 'Pengaturan tidak dikenal.' });
  const limits: Record<string, [number, number]> = { captureDuration: [10, 600], stylingDuration: [10, 600], autoBurstInterval: [2, 30], livePhotoDuration: [2, 10], printerCopies: [1, 10], price: [0, 10000000] };
  for (const [key, [min, max]] of Object.entries(limits)) {
    if (updates[key] !== undefined && (!Number.isInteger(updates[key]) || updates[key] < min || updates[key] > max)) {
      return res.status(400).json({ error: `Nilai ${key} di luar batas.` });
    }
  }
  if (updates.silentPrintEnabled !== undefined && typeof updates.silentPrintEnabled !== 'boolean') return res.status(400).json({ error: 'Pengaturan cetak tidak valid.' });
  if (updates.isPaid !== undefined && typeof updates.isPaid !== 'boolean') return res.status(400).json({ error: 'Pengaturan status berbayar tidak valid.' });
  if (updates.operatorPin !== undefined && (typeof updates.operatorPin !== 'string' || updates.operatorPin.length < 4 || updates.operatorPin.length > 8)) {
    return res.status(400).json({ error: 'PIN Operator harus 4-8 karakter/digit.' });
  }
  for (const key of ['defaultLayout', 'defaultStyle', 'cameraAdapter', 'printerName', 'paymentGateway', 'dokuMode']) {
    if (updates[key] !== undefined && !(key === 'printerName' && updates[key] === null) && (typeof updates[key] !== 'string' || updates[key].length > 200)) return res.status(400).json({ error: 'Pengaturan perangkat tidak valid.' });
  }

  if (updates.allowedLayouts !== undefined && updates.allowedLayouts !== null && !Array.isArray(updates.allowedLayouts)) {
    return res.status(400).json({ error: 'Daftar layout yang diizinkan harus berupa array.' });
  }
  if (updates.allowedStyles !== undefined && updates.allowedStyles !== null && !Array.isArray(updates.allowedStyles)) {
    return res.status(400).json({ error: 'Daftar border yang diizinkan harus berupa array.' });
  }

  const updatedData: any = {};
  if (updates.mode) updatedData.mode = updates.mode;
  if (updates.captureDuration !== undefined) updatedData.captureDuration = Number(updates.captureDuration);
  if (updates.stylingDuration !== undefined) updatedData.stylingDuration = Number(updates.stylingDuration);
  if (updates.autoBurstInterval !== undefined) updatedData.autoBurstInterval = Number(updates.autoBurstInterval);
  if (updates.livePhotoDuration !== undefined) updatedData.livePhotoDuration = Math.max(2, Math.min(10, Number(updates.livePhotoDuration)));
  if (updates.defaultLayout) updatedData.defaultLayout = String(updates.defaultLayout);
  if (updates.defaultStyle) updatedData.defaultStyle = String(updates.defaultStyle);
  if (updates.allowedLayouts !== undefined) {
    const normalized = normalizeStringList(updates.allowedLayouts);
    updatedData.allowedLayouts = normalized === null ? Prisma.DbNull : normalized;
  }
  if (updates.allowedStyles !== undefined) {
    const normalized = normalizeStringList(updates.allowedStyles);
    updatedData.allowedStyles = normalized === null ? Prisma.DbNull : normalized;
  }
  if (Array.isArray(updatedData.allowedLayouts) && updatedData.allowedLayouts.length > 0) {
    const candidateLayout = updatedData.defaultLayout || activeBoothSettings.defaultLayout;
    if (!updatedData.allowedLayouts.includes(candidateLayout)) {
      updatedData.defaultLayout = updatedData.allowedLayouts[0];
    }
  }
  if (Array.isArray(updatedData.allowedStyles) && updatedData.allowedStyles.length > 0) {
    const candidateStyle = updatedData.defaultStyle || activeBoothSettings.defaultStyle;
    if (!updatedData.allowedStyles.includes(candidateStyle)) {
      updatedData.defaultStyle = updatedData.allowedStyles[0];
    }
  }
  if (updates.cameraAdapter) updatedData.cameraAdapter = String(updates.cameraAdapter);
  if (updates.printerName !== undefined) updatedData.printerName = updates.printerName;
  if (updates.printerCopies !== undefined) updatedData.printerCopies = Math.max(1, Math.min(10, Number(updates.printerCopies)));
  if (updates.silentPrintEnabled !== undefined) updatedData.silentPrintEnabled = Boolean(updates.silentPrintEnabled);
  if (updates.isPaid !== undefined) updatedData.isPaid = Boolean(updates.isPaid);
  if (updates.price !== undefined) updatedData.price = Math.max(0, Number(updates.price));
  if (updates.paymentGateway) updatedData.paymentGateway = String(updates.paymentGateway).toUpperCase();
  if (updates.dokuMode) updatedData.dokuMode = String(updates.dokuMode);
  if (updates.operatorPin !== undefined) setActiveOperatorPin(String(updates.operatorPin));

  try {
    const saved = await prisma.boothSetting.upsert({
      where: { id: 'default' },
      update: updatedData,
      create: { id: 'default', ...updatedData },
    });

    const savedAllowedLayouts = normalizeStringList((saved as any).allowedLayouts);
    const savedAllowedStyles = normalizeStringList((saved as any).allowedStyles);
    const finalSettings: BoothGlobalSettings = {
      mode: saved.mode === 'MODEL_2' ? 'MODEL_2' : 'MODEL_1',
      captureDuration: saved.captureDuration,
      stylingDuration: saved.stylingDuration,
      autoBurstInterval: saved.autoBurstInterval,
      livePhotoDuration: (saved as any).livePhotoDuration || 5,
      defaultLayout:
        savedAllowedLayouts && !savedAllowedLayouts.includes(saved.defaultLayout)
          ? savedAllowedLayouts[0]
          : saved.defaultLayout,
      defaultStyle:
        savedAllowedStyles && !savedAllowedStyles.includes(saved.defaultStyle)
          ? savedAllowedStyles[0]
          : saved.defaultStyle,
      allowedLayouts: savedAllowedLayouts,
      allowedStyles: savedAllowedStyles,
      cameraAdapter: saved.cameraAdapter,
      printerName: saved.printerName,
      printerCopies: saved.printerCopies,
      silentPrintEnabled: saved.silentPrintEnabled,
      isPaid: Boolean(saved.isPaid),
      price: saved.price ?? 25000,
      paymentGateway: activeDefaultGateway(),
      dokuMode: DOKU_MODE,
    };
    activeBoothSettings = finalSettings;

    res.json({
      success: true,
      settings: finalSettings,
      message: 'Pengaturan bilik foto berhasil diperbarui.',
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 10. GET COMPLETE BOOTH SESSION HISTORY (For Admin & Organizer Telemetry)
router.get('/history', authMiddleware, requireRole(['ADMIN', 'ORGANIZER']), async (req: AuthRequest, res: Response) => {
  try {
    const claims = await prisma.sessionClaim.findMany({
      where: req.user!.role === 'ADMIN' ? {} : { event: { organizerId: req.user!.userId } },
      orderBy: { createdAt: 'desc' },
      take: 100,
      include: {
        event: {
          select: { id: true, slug: true, title: true },
        },
      },
    });

    // Batch-verify live published Media IDs so /portal/sessions stays synchronized if an item was deleted from gallery
    const candidateMediaIds = new Set<number>();
    for (const c of claims) {
      const assetsMap = (c.metadata as any)?.publicGallery?.assets;
      if (assetsMap && typeof assetsMap === 'object') {
        for (const entry of Object.values(assetsMap) as Array<{ mediaId?: unknown }>) {
          const mid = Number(entry?.mediaId);
          if (Number.isInteger(mid) && mid > 0) candidateMediaIds.add(mid);
        }
      }
    }
    const existingPublicRows =
      candidateMediaIds.size > 0
        ? await prisma.media.findMany({
            where: { id: { in: Array.from(candidateMediaIds) } },
            select: { id: true },
          })
        : [];
    const liveMediaIds = new Set<number>(existingPublicRows.map((r) => r.id));

    const history = claims.map((c) => {
      const meta = (c.metadata as any) || {};
      const savedFiles = meta.files || {};
      const sessionId = meta.sessionId || c.id;
      const eventSlug = c.event?.slug || 'powerplay-3';
      const paths = getSessionStoragePaths(eventSlug, sessionId);

      let diskRawStills: string[] = [];
      let diskRawStillsFiltered: string[] = [];
      let diskRawVideos: string[] = [];
      let diskRawVideosFiltered: string[] = [];
      let diskOriginalStrip: string | null = null;
      let diskFinalWebm: string | null = null;
      let diskOrigWebm: string | null = null;
      let diskFinalGif: string | null = null;
      let diskOrigGif: string | null = null;
      const allFilesList: Array<{ name: string; folder: 'final' | 'raw'; size: number; url: string }> = [];

      try {
        if (fs.existsSync(paths.finalDir)) {
          const finalFiles = fs.readdirSync(paths.finalDir);
          for (const f of finalFiles) {
            if (f === 'manifest.json') continue;
            const fullPath = path.join(paths.finalDir, f);
            const size = fs.existsSync(fullPath) ? fs.statSync(fullPath).size : 0;
            allFilesList.push({
              name: f,
              folder: 'final',
              size,
              url: `/api/booth/session/${sessionId}/file/final/${f}`,
            });
            if (f === 'strip_original.png') diskOriginalStrip = 'strip_original.png';
            if (f === 'strip_ios.mp4' || f === 'strip.mp4' || f === 'strip.webm') diskFinalWebm = f;
            if (f === 'strip_original_ios.mp4' || f === 'strip_original.mp4' || f === 'strip_original.webm') diskOrigWebm = f;
            if (f === 'strip.gif') diskFinalGif = 'strip.gif';
            if (f === 'strip_original.gif') diskOrigGif = 'strip_original.gif';
          }
        }
        if (fs.existsSync(paths.rawDir)) {
          const rawFiles = fs.readdirSync(paths.rawDir);
          for (const f of rawFiles) {
            const fullPath = path.join(paths.rawDir, f);
            const size = fs.existsSync(fullPath) ? fs.statSync(fullPath).size : 0;
            allFilesList.push({
              name: f,
              folder: 'raw',
              size,
              url: `/api/booth/session/${sessionId}/file/raw/${f}`,
            });
            if ((f.endsWith('.png') || f.endsWith('.jpg')) && !f.includes('_filtered')) diskRawStills.push(f);
            if ((f.endsWith('.png') || f.endsWith('.jpg')) && f.includes('_filtered')) diskRawStillsFiltered.push(f);
            if ((f.endsWith('.mp4') || f.endsWith('.webm')) && !f.includes('_filtered')) diskRawVideos.push(f);
            if ((f.endsWith('.mp4') || f.endsWith('.webm')) && f.includes('_filtered')) diskRawVideosFiltered.push(f);
          }
        }
      } catch {}

      const effectiveWebm = savedFiles.finalWebm || diskFinalWebm;
      const effectiveGif = savedFiles.finalGif || diskFinalGif;
      const effectiveOriginalStrip = savedFiles.originalStrip || diskOriginalStrip;
      const effectiveOrigWebm = savedFiles.originalWebm || diskOrigWebm;
      const effectiveOrigGif = savedFiles.originalGif || diskOrigGif;

      const mergedRawStills: string[] =
        savedFiles.rawStills && savedFiles.rawStills.length > 0 ? savedFiles.rawStills : diskRawStills;
      const mergedRawStillsFiltered: string[] =
        savedFiles.rawStillsFiltered && savedFiles.rawStillsFiltered.length > 0
          ? savedFiles.rawStillsFiltered
          : diskRawStillsFiltered;
      const mergedRawVideos: string[] =
        savedFiles.rawVideos && savedFiles.rawVideos.length > 0 ? savedFiles.rawVideos : diskRawVideos;
      const mergedRawVideosFiltered: string[] =
        savedFiles.rawVideosFiltered && savedFiles.rawVideosFiltered.length > 0
          ? savedFiles.rawVideosFiltered
          : diskRawVideosFiltered;

      const mergedFiles = {
        finalStrip: 'strip.png',
        originalStrip: effectiveOriginalStrip,
        finalGif: effectiveGif,
        originalGif: effectiveOrigGif,
        finalWebm: effectiveWebm,
        originalWebm: effectiveOrigWebm,
        rawStills: mergedRawStills,
        rawStillsFiltered: mergedRawStillsFiltered,
        rawVideos: mergedRawVideos,
        rawVideosFiltered: mergedRawVideosFiltered,
        allFiles: allFilesList,
      };

      const hasStrip = fs.existsSync(path.join(paths.finalDir, 'strip.png'));
      const stripUrl = hasStrip ? `/api/booth/session/${sessionId}/file/final/strip.png` : null;
      const videoUrl = effectiveWebm ? `/api/booth/session/${sessionId}/file/final/strip_ios.mp4` : null;
      const boomerangUrl = effectiveWebm ? `/api/booth/session/${sessionId}/file/final/strip_boomerang.mp4` : null;
      const gifUrl = effectiveGif ? `/api/booth/session/${sessionId}/file/final/strip.gif` : null;
      const rawStillUrls = (mergedRawStillsFiltered.length > 0 ? mergedRawStillsFiltered : mergedRawStills).map(
        (f: string) => `/api/booth/session/${sessionId}/file/raw/${f}`
      );
      const rawVideoUrls = (mergedRawVideosFiltered.length > 0 ? mergedRawVideosFiltered : mergedRawVideos).map(
        (f: string) => `/api/booth/session/${sessionId}/file/raw/${toIosVideoFilename(f)}`
      );
      const downloadAllUrl = hasStrip ? `/api/booth/session/${sessionId}/download-all` : null;
      const claimToken = meta.claimToken || sessionId;
      const availableAssets = resolveSessionAvailableAssets({
        sessionId,
        eventSlug,
        style: meta.style,
        createdAt: c.createdAt,
        metadata: meta,
      });
      const publicGallery = buildPublicGallerySummary({
        availableAssets,
        metadata: meta,
        liveMediaIds,
      });

      return {
        id: c.id,
        sessionId,
        event: c.event,
        mode: meta.mode || 'MODEL_1',
        layout: meta.layout || '4-cut',
        style: meta.style || 'signature',
        filterType: meta.filterType || 'normal',
        isUnlocked: Boolean(meta.isUnlocked),
        uploadStatus: meta.uploadStatus || (allFilesList.length > 0 ? 'COMPLETED' : 'PENDING_MEDIA'),
        printCount: Number(meta.printCount || 0),
        lead: meta.lead || null,
        thumbnailUrl: stripUrl,
        stripUrl,
        videoUrl,
        boomerangUrl,
        gifUrl,
        rawStillUrls,
        rawVideoUrls,
        downloadAllUrl,
        claimUrl: `/c/${claimToken}`,
        createdAt: c.createdAt,
        publicGallery,
        files: mergedFiles,
      };
    });

    res.json({
      success: true,
      total: history.length,
      totalSessions: history.length,
      publicSessionsCount: history.filter((h) => h.publicGallery.isPublic).length,
      publicAssetsCount: history.reduce((acc, h) => acc + h.publicGallery.publishedCount, 0),
      history,
      sessions: history,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 10b. TOGGLE OR SELECT PUBLIC GALLERY ASSETS FOR ONE BOOTH SESSION (Admin / Event Organizer)
router.patch(
  '/session/:token/public-visibility',
  authMiddleware,
  requireRole(['ADMIN', 'ORGANIZER']),
  async (req: AuthRequest, res: Response) => {
    const token = String(req.params.token || '').trim();
    if (!token || token.length < 6) {
      return res.status(400).json({ error: 'ID sesi photobooth tidak valid.' });
    }

    const { isPublic, assetKeys, preset, mode } = req.body || {};
    if (
      isPublic !== undefined &&
      typeof isPublic !== 'boolean'
    ) {
      return res.status(400).json({ error: 'Parameter isPublic harus berupa boolean.' });
    }
    if (
      assetKeys !== undefined &&
      (!Array.isArray(assetKeys) || !assetKeys.every((k) => typeof k === 'string'))
    ) {
      return res.status(400).json({ error: 'Parameter assetKeys harus berupa array string.' });
    }
    const validPresets: PublicPreset[] = ['strip', 'strip_video', 'all', 'custom'];
    if (preset !== undefined && !validPresets.includes(preset)) {
      return res.status(400).json({ error: 'Preset aset tidak dikenali.' });
    }
    const validModes: PublicSyncMode[] = ['replace', 'add', 'remove'];
    if (mode !== undefined && !validModes.includes(mode)) {
      return res.status(400).json({ error: 'Mode sinkronisasi tidak dikenali.' });
    }

    try {
      const result = await syncSessionPublicVisibility({
        sessionIdOrClaimId: token,
        isPublic,
        assetKeys,
        preset,
        mode,
        actorUserId: req.user!.userId,
        actorRole: req.user!.role,
        ipAddress: req.ip,
      });

      return res.json({
        success: true,
        ...result,
        message: result.publicGallery.isPublic
          ? `Tampil di galeri publik (${result.publicGallery.publishedCount} item).`
          : 'Hasil sesi ditarik menjadi privat.',
      });
    } catch (err: any) {
      const status = Number(err?.statusCode) || 500;
      return res.status(status).json({ error: err?.message || 'Gagal memperbarui visibilitas publik sesi.' });
    }
  }
);

// 10c. BULK TOGGLE PUBLIC GALLERY VISIBILITY FOR MULTIPLE BOOTH SESSIONS
router.post(
  '/sessions/public-visibility/bulk',
  authMiddleware,
  requireRole(['ADMIN', 'ORGANIZER']),
  async (req: AuthRequest, res: Response) => {
    const { sessionIds, isPublic, preset } = req.body || {};
    if (!Array.isArray(sessionIds) || sessionIds.length === 0) {
      return res.status(400).json({ error: 'Pilih minimal satu sesi photobooth.' });
    }
    if (sessionIds.length > 100) {
      return res.status(400).json({ error: 'Maksimal 100 sesi per pembaruan massal.' });
    }
    if (typeof isPublic !== 'boolean') {
      return res.status(400).json({ error: 'Status isPublic (boolean) wajib disertakan.' });
    }
    const validPresets: PublicPreset[] = ['strip', 'strip_video', 'all', 'custom'];
    const safePreset: PublicPreset = validPresets.includes(preset) ? preset : 'strip';

    const uniqueSessionIds = Array.from(
      new Set(sessionIds.map((id: unknown) => String(id || '').trim()).filter(Boolean))
    );

    let updatedSessions = 0;
    let totalAdded = 0;
    let totalRemoved = 0;
    const errors: Array<{ sessionId: string; error: string }> = [];
    const results: Array<{ sessionId: string; publicGallery: any }> = [];

    for (const sid of uniqueSessionIds) {
      try {
        const resItem = await syncSessionPublicVisibility({
          sessionIdOrClaimId: sid,
          isPublic,
          preset: isPublic ? safePreset : undefined,
          mode: 'replace',
          actorUserId: req.user!.userId,
          actorRole: req.user!.role,
          ipAddress: req.ip,
        });
        updatedSessions++;
        totalAdded += resItem.addedCount;
        totalRemoved += resItem.removedCount;
        results.push({ sessionId: resItem.sessionId, publicGallery: resItem.publicGallery });
      } catch (err: any) {
        errors.push({ sessionId: sid, error: err?.message || 'Gagal diproses' });
      }
    }

    if (updatedSessions === 0 && errors.length > 0) {
      return res.status(400).json({
        success: false,
        error: errors[0].error,
        errors,
      });
    }

    return res.json({
      success: true,
      updatedSessions,
      addedCount: totalAdded,
      removedCount: totalRemoved,
      results,
      errors,
      message: isPublic
        ? `${updatedSessions} sesi dipublikasikan ke galeri acara (${totalAdded} item baru).`
        : `${updatedSessions} sesi ditarik dari galeri publik (${totalRemoved} item dihapus).`,
    });
  }
);

// 11. RECORD PHYSICAL PRINT JOB
router.post('/print-job', authMiddleware, requireRole(['ADMIN', 'ORGANIZER']), async (req: AuthRequest, res: Response) => {
  const { sessionId, copies = 1 } = req.body;
  if (typeof sessionId !== 'string' || !Number.isInteger(copies) || copies < 1 || copies > 10) {
    return res.status(400).json({ error: 'Sesi dan jumlah cetak (1–10) wajib valid.' });
  }

  try {
    // Increment print count in database metadata if session found
    if (sessionId) {
      const claims = await prisma.sessionClaim.findMany({
        where: { ...(req.user!.role === 'ADMIN' ? {} : { event: { organizerId: req.user!.userId } }), metadata: { path: ['sessionId'], equals: sessionId } },
        take: 1,
      });
      const matchingClaim = claims.find((c) => {
        const meta = (c.metadata as any) || {};
        return meta.sessionId === sessionId;
      });

      if (!matchingClaim) return res.status(404).json({ error: 'Sesi tidak ditemukan.' });
      let currentPrintCount = Number(copies);
      if (matchingClaim) {
        const meta = (matchingClaim.metadata as any) || {};
        meta.printCount = (meta.printCount || 0) + Number(copies);
        currentPrintCount = meta.printCount;
        await prisma.sessionClaim.update({
          where: { id: matchingClaim.id },
          data: { metadata: meta },
        });
      }

      const meta = (matchingClaim.metadata as any) || {};
      const stripDiskPath = path.join(getSessionStoragePaths(meta?.eventSlug || '', sessionId).finalDir, 'strip.png');
      const hasStripFile = fs.existsSync(stripDiskPath);
      const sessionLayout = typeof meta.layout === 'string' && meta.layout ? meta.layout : 'a5-collage';
      const printLayout =
        sessionLayout === '4-cut'
          ? 'strip_2x6'
          : sessionLayout.startsWith('a5')
          ? 'paper_a5'
          : 'card_4r';

      return res.json({
        success: true,
        sessionId,
        copies,
        printCount: currentPrintCount,
        status: 'RECORDED',
        layout: sessionLayout,
        printLayout,
        imagePath: hasStripFile ? stripDiskPath : undefined,
        imageUrl: hasStripFile ? `/api/booth/session/${sessionId}/file/final/strip.png` : undefined,
        message: 'Perintah cetak fisik berhasil dicatat.',
      });
    }

    res.json({
      success: true,
      sessionId,
      copies,
      printCount: Number(copies),
      status: 'RECORDED',
      message: 'Perintah cetak fisik berhasil dicatat.',
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;

