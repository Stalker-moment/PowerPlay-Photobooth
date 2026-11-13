import express, { Request, Response } from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { prisma } from '../prisma.js';
import { authMiddleware, optionalAuth, AuthRequest, requireRole } from '../middleware/auth.js';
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
  FinalizeSessionInput,
} from '../services/boothSessionService.js';

const router = express.Router();

// Rate limiting map for token resolve / unlock
const resolveThrottle = new Map<string, { count: number; resetAt: number }>();

function checkResolveRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = resolveThrottle.get(ip);
  if (!entry || now > entry.resetAt) {
    resolveThrottle.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 60) {
    return false;
  }
  entry.count += 1;
  return true;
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

  // Public booth fallback: Always prioritize official powerplay-photobooth event
  let fallback = await prisma.event.findUnique({
    where: { slug: 'powerplay-photobooth' },
  });

  if (!fallback) {
    const admin = await prisma.user.findFirst({ where: { role: 'ADMIN' } });
    fallback = await prisma.event.create({
      data: {
        title: 'CAM. PowerPlay 3.0 Photobooth',
        slug: 'powerplay-photobooth',
        description: 'Acara resmi bilik foto CAM. PowerPlay 3.0. Seluruh sesi foto stand bilik tersimpan di sini.',
        location: 'Bilik Stand Photobooth',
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

    // Save all assets to disk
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

    // Generate direct file URLs
    const rawStills = Array.isArray(savedFiles.rawStills)
      ? savedFiles.rawStills.map((f: string) => `/api/booth/session/${token}/file/raw/${f}`)
      : [];
    const rawStillsFiltered = Array.isArray(savedFiles.rawStillsFiltered)
      ? savedFiles.rawStillsFiltered.map((f: string) => `/api/booth/session/${token}/file/raw/${f}`)
      : [];
    const rawVideos = Array.isArray(savedFiles.rawVideos)
      ? savedFiles.rawVideos.map((f: string) => `/api/booth/session/${token}/file/raw/${f}`)
      : [];
    const rawVideosFiltered = Array.isArray(savedFiles.rawVideosFiltered)
      ? savedFiles.rawVideosFiltered.map((f: string) => `/api/booth/session/${token}/file/raw/${f}`)
      : [];

    // Reveal asset links only after participant registration.
    res.json({
      success: true,
      isUnlocked,
      uploadStatus,
      isMediaReady,
      event: claim.event,
      sessionId: metadata.sessionId,
      metadata: {
        mode: metadata.mode,
        layout: metadata.layout,
        style: metadata.style,
        filterType: metadata.filterType || 'normal',
        uploadStatus,
      },
      // Participant contact details are available only to authorized event staff.
      unlockedAt: metadata.unlockedAt,
      files: (isUnlocked && isMediaReady) ? {
        stripUrl: `/api/booth/session/${token}/file/final/strip.png`,
        originalStripUrl: savedFiles.originalStrip ? `/api/booth/session/${token}/file/final/${savedFiles.originalStrip}` : null,
        gifUrl: savedFiles.finalGif ? `/api/booth/session/${token}/file/final/strip.gif` : null,
        originalGifUrl: savedFiles.originalGif ? `/api/booth/session/${token}/file/final/${savedFiles.originalGif}` : null,
        webmUrl: savedFiles.finalWebm ? `/api/booth/session/${token}/file/final/${savedFiles.finalWebm}` : null,
        originalWebmUrl: savedFiles.originalWebm ? `/api/booth/session/${token}/file/final/${savedFiles.originalWebm}` : null,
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

// 4. UNLOCK BOOTH SESSION (Lead Capture Submission)
router.post('/session/:token/unlock', async (req: Request, res: Response) => {
  const token = req.params.token;
  const { name, phone, email, gender } = req.body;

  if (!token || typeof token !== 'string') {
    return res.status(400).json({ error: 'Token claim tidak valid.' });
  }

  // Validate form fields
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

  try {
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
      name: name.trim(),
      phone: phone.trim(),
      email: email.trim().toLowerCase(),
      gender: gender.trim(),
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
      },
    });

    const savedFiles = currentMeta.files || {};
    const rawStills = Array.isArray(savedFiles.rawStills)
      ? savedFiles.rawStills.map((f: string) => `/api/booth/session/${token}/file/raw/${f}`)
      : [];
    const rawStillsFiltered = Array.isArray(savedFiles.rawStillsFiltered)
      ? savedFiles.rawStillsFiltered.map((f: string) => `/api/booth/session/${token}/file/raw/${f}`)
      : [];
    const rawVideos = Array.isArray(savedFiles.rawVideos)
      ? savedFiles.rawVideos.map((f: string) => `/api/booth/session/${token}/file/raw/${f}`)
      : [];
    const rawVideosFiltered = Array.isArray(savedFiles.rawVideosFiltered)
      ? savedFiles.rawVideosFiltered.map((f: string) => `/api/booth/session/${token}/file/raw/${f}`)
      : [];

    const hasFiles = Boolean(savedFiles && Object.keys(savedFiles).length > 0);
    const uploadStatus = currentMeta.uploadStatus || (hasFiles ? 'COMPLETED' : 'PENDING_MEDIA');
    const isMediaReady = uploadStatus === 'COMPLETED' && hasFiles;

    res.json({
      success: true,
      isUnlocked: true,
      uploadStatus,
      isMediaReady,
      message: isMediaReady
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
        webmUrl: savedFiles.finalWebm ? `/api/booth/session/${token}/file/final/${savedFiles.finalWebm}` : null,
        originalWebmUrl: savedFiles.originalWebm ? `/api/booth/session/${token}/file/final/${savedFiles.originalWebm}` : null,
        rawStills,
        rawStillsFiltered,
        rawVideos,
        rawVideosFiltered,
      } : undefined,
      downloadAllUrl: isMediaReady ? `/api/booth/session/${token}/download-all` : undefined,
    });
  } catch (err: any) {
    console.error('Error unlocking booth session:', err);
    res.status(500).json({ error: err.message });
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
    const targetFilePath = path.join(targetDir, safeFilename);

    if (!fs.existsSync(targetFilePath)) {
      return res.status(404).json({ error: 'File not found on disk.' });
    }

    // Determine MIME type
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

    res.setHeader('Content-Type', mimeMap[ext] || 'application/octet-stream');
    res.setHeader('Cache-Control', 'private, no-store');
    res.setHeader('Access-Control-Allow-Origin', '*');
    res.setHeader('Access-Control-Allow-Methods', 'GET, HEAD, OPTIONS');
    res.setHeader('Access-Control-Allow-Headers', 'Content-Type, Range');
    if (req.query.download === '1' || req.query.download === 'true') {
      res.setHeader('Content-Disposition', `attachment; filename="${safeFilename}"`);
    } else {
      res.setHeader('Content-Disposition', `inline; filename="${safeFilename}"`);
    }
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
  defaultLayout: string;
  defaultStyle: string;
  cameraAdapter: string;
  printerName: string | null;
  printerCopies: number;
  silentPrintEnabled: boolean;
}

let activeBoothSettings: BoothGlobalSettings = {
  mode: 'MODEL_1',
  captureDuration: 60,
  stylingDuration: 120,
  autoBurstInterval: 4,
  defaultLayout: '4-cut',
  defaultStyle: 'signature',
  cameraAdapter: 'opencv',
  printerName: null,
  printerCopies: 1,
  silentPrintEnabled: true,
};

async function getDurableBoothSettings(): Promise<BoothGlobalSettings> {
  try {
    const record = await prisma.boothSetting.findUnique({
      where: { id: 'default' },
    });
    if (record) {
      activeBoothSettings = {
        mode: record.mode === 'MODEL_2' ? 'MODEL_2' : 'MODEL_1',
        captureDuration: record.captureDuration,
        stylingDuration: record.stylingDuration,
        autoBurstInterval: record.autoBurstInterval,
        defaultLayout: record.defaultLayout,
        defaultStyle: record.defaultStyle,
        cameraAdapter: record.cameraAdapter,
        printerName: record.printerName,
        printerCopies: record.printerCopies,
        silentPrintEnabled: record.silentPrintEnabled,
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
        defaultLayout: '4-cut',
        defaultStyle: 'signature',
        cameraAdapter: 'opencv',
        printerName: null,
        printerCopies: 1,
        silentPrintEnabled: true,
      },
    });
    activeBoothSettings = {
      mode: 'MODEL_1',
      captureDuration: created.captureDuration,
      stylingDuration: created.stylingDuration,
      autoBurstInterval: created.autoBurstInterval,
      defaultLayout: created.defaultLayout,
      defaultStyle: created.defaultStyle,
      cameraAdapter: created.cameraAdapter,
      printerName: created.printerName,
      printerCopies: created.printerCopies,
      silentPrintEnabled: created.silentPrintEnabled,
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

  const allowed = [
    'mode',
    'captureDuration',
    'stylingDuration',
    'autoBurstInterval',
    'defaultLayout',
    'defaultStyle',
    'cameraAdapter',
    'printerName',
    'printerCopies',
    'silentPrintEnabled',
    'operatorPin',
  ];
  if (Object.keys(updates).some(key => !allowed.includes(key))) return res.status(400).json({ error: 'Pengaturan tidak dikenal.' });
  const limits: Record<string, [number, number]> = { captureDuration: [10, 600], stylingDuration: [10, 600], autoBurstInterval: [2, 30], printerCopies: [1, 10] };
  for (const [key, [min, max]] of Object.entries(limits)) {
    if (updates[key] !== undefined && (!Number.isInteger(updates[key]) || updates[key] < min || updates[key] > max)) {
      return res.status(400).json({ error: `Nilai ${key} di luar batas.` });
    }
  }
  if (updates.silentPrintEnabled !== undefined && typeof updates.silentPrintEnabled !== 'boolean') return res.status(400).json({ error: 'Pengaturan cetak tidak valid.' });
  if (updates.operatorPin !== undefined && (typeof updates.operatorPin !== 'string' || updates.operatorPin.length < 4 || updates.operatorPin.length > 8)) {
    return res.status(400).json({ error: 'PIN Operator harus 4-8 karakter/digit.' });
  }
  for (const key of ['defaultLayout', 'defaultStyle', 'cameraAdapter', 'printerName']) {
    if (updates[key] !== undefined && !(key === 'printerName' && updates[key] === null) && (typeof updates[key] !== 'string' || updates[key].length > 200)) return res.status(400).json({ error: 'Pengaturan perangkat tidak valid.' });
  }

  const updatedData: any = {};
  if (updates.mode) updatedData.mode = updates.mode;
  if (updates.captureDuration !== undefined) updatedData.captureDuration = Number(updates.captureDuration);
  if (updates.stylingDuration !== undefined) updatedData.stylingDuration = Number(updates.stylingDuration);
  if (updates.autoBurstInterval !== undefined) updatedData.autoBurstInterval = Number(updates.autoBurstInterval);
  if (updates.defaultLayout) updatedData.defaultLayout = String(updates.defaultLayout);
  if (updates.defaultStyle) updatedData.defaultStyle = String(updates.defaultStyle);
  if (updates.cameraAdapter) updatedData.cameraAdapter = String(updates.cameraAdapter);
  if (updates.printerName !== undefined) updatedData.printerName = updates.printerName;
  if (updates.printerCopies !== undefined) updatedData.printerCopies = Math.max(1, Math.min(10, Number(updates.printerCopies)));
  if (updates.silentPrintEnabled !== undefined) updatedData.silentPrintEnabled = Boolean(updates.silentPrintEnabled);
  if (updates.operatorPin !== undefined) updatedData.operatorPin = String(updates.operatorPin);

  try {
    const saved = await prisma.boothSetting.upsert({
      where: { id: 'default' },
      update: updatedData,
      create: { id: 'default', ...updatedData },
    });

    const finalSettings: BoothGlobalSettings = {
      mode: saved.mode === 'MODEL_2' ? 'MODEL_2' : 'MODEL_1',
      captureDuration: saved.captureDuration,
      stylingDuration: saved.stylingDuration,
      autoBurstInterval: saved.autoBurstInterval,
      defaultLayout: saved.defaultLayout,
      defaultStyle: saved.defaultStyle,
      cameraAdapter: saved.cameraAdapter,
      printerName: saved.printerName,
      printerCopies: saved.printerCopies,
      silentPrintEnabled: saved.silentPrintEnabled,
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

    const history = claims.map((c) => {
      const meta = (c.metadata as any) || {};
      const savedFiles = meta.files || {};
      const sessionId = meta.sessionId || c.id;
      const eventSlug = c.event?.slug || 'powerplay-photobooth';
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
            if (f === 'strip.mp4' || f === 'strip.webm') diskFinalWebm = f;
            if (f === 'strip_original.mp4' || f === 'strip_original.webm') diskOrigWebm = f;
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

      const mergedFiles = {
        finalStrip: 'strip.png',
        originalStrip: effectiveOriginalStrip,
        finalGif: effectiveGif,
        originalGif: effectiveOrigGif,
        finalWebm: effectiveWebm,
        originalWebm: effectiveOrigWebm,
        rawStills: (savedFiles.rawStills && savedFiles.rawStills.length > 0) ? savedFiles.rawStills : diskRawStills,
        rawStillsFiltered: (savedFiles.rawStillsFiltered && savedFiles.rawStillsFiltered.length > 0) ? savedFiles.rawStillsFiltered : diskRawStillsFiltered,
        rawVideos: (savedFiles.rawVideos && savedFiles.rawVideos.length > 0) ? savedFiles.rawVideos : diskRawVideos,
        rawVideosFiltered: (savedFiles.rawVideosFiltered && savedFiles.rawVideosFiltered.length > 0) ? savedFiles.rawVideosFiltered : diskRawVideosFiltered,
        allFiles: allFilesList,
      };

      const stripUrl = `/api/booth/session/${sessionId}/file/final/strip.png`;
      const videoUrl = effectiveWebm ? `/api/booth/session/${sessionId}/file/final/${effectiveWebm}` : null;
      const gifUrl = effectiveGif ? `/api/booth/session/${sessionId}/file/final/strip.gif` : null;
      const claimToken = meta.claimToken || sessionId;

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
        gifUrl,
        claimUrl: `/c/${claimToken}`,
        createdAt: c.createdAt,
        files: mergedFiles,
      };
    });

    res.json({
      success: true,
      total: history.length,
      totalSessions: history.length,
      history,
      sessions: history,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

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

      return res.json({
        success: true,
        sessionId,
        copies,
        printCount: currentPrintCount,
        status: 'SPOOLED',
        message: 'Perintah cetak fisik berhasil dicatat.',
      });
    }

    res.json({
      success: true,
      sessionId,
      copies,
      printCount: Number(copies),
      status: 'SPOOLED',
      message: 'Perintah cetak fisik berhasil dicatat.',
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;

