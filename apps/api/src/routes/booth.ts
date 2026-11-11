import express, { Request, Response } from 'express';
import crypto from 'crypto';
import path from 'path';
import fs from 'fs';
import { prisma } from '../prisma.js';
import { authMiddleware, AuthRequest, requireRole } from '../middleware/auth.js';
import {
  initSessionDirectories,
  saveSessionFilesToDisk,
  createBoothSessionClaimRecord,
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

async function resolveOrCreateEvent(eventId?: string, eventSlug?: string) {
  // Public booth creation never provisions events or selects a private event by ID.
  return prisma.event.findFirst({
    where: {
      ...(eventId ? { id: eventId } : eventSlug ? { slug: eventSlug } : {}),
      isPublic: true,
      accessMode: 'PUBLIC',
    },
    orderBy: { createdAt: 'desc' },
  });
}

// 1. START BOOTH SESSION
router.post('/session/start', async (req: Request, res: Response) => {
  const { eventSlug, eventId, mode = 'MODEL_1' } = req.body;

  try {
    const event = await resolveOrCreateEvent(eventId, eventSlug);
    if (!event) return res.status(404).json({ error: 'Acara booth belum tersedia. Hubungi panitia.' });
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

// 2. FINALIZE BOOTH SESSION & GENERATE QR CLAIM TOKEN
router.post('/session/finalize', async (req: Request, res: Response) => {
  const {
    eventId,
    eventSlug,
    sessionId,
    mode = 'MODEL_1',
    layout = '4-cut',
    style = 'signature',
    finalStripBase64,
    finalGifBase64,
    finalWebmBase64,
    rawTakes = [],
  }: FinalizeSessionInput = req.body;

  try {
    if (typeof sessionId !== 'string' || !/^camsess_[0-9]+_[a-f0-9]{48}$/.test(sessionId)) {
      return res.status(400).json({ error: 'sessionId is required.' });
    }
    if (!finalStripBase64) {
      return res.status(400).json({ error: 'finalStripBase64 is required.' });
    }

    const event = await resolveOrCreateEvent(eventId, eventSlug);
    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    const paths = getSessionStoragePaths(event.slug, sessionId);
    if (!fs.existsSync(paths.rawDir) || !fs.existsSync(paths.finalDir)) return res.status(404).json({ error: 'Sesi belum dimulai atau acara tidak sesuai.' });
    if (fs.existsSync(path.join(paths.finalDir, 'strip.png'))) return res.status(409).json({ error: 'Sesi ini sudah disimpan.' });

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
        finalGifBase64,
        finalWebmBase64,
        rawTakes,
      },
      paths
    );

    // Generate cryptographic claim token & create record in DB
    const claimResult = await createBoothSessionClaimRecord({
      eventId: event.id,
      eventSlug: event.slug,
      sessionId,
      mode,
      layout,
      style,
      files: savedFiles,
    });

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
    });
  } catch (err: any) {
    console.error('Error finalizing booth session:', err);
    res.status(500).json({ error: err.message });
  }
});

// 3. RESOLVE BOOTH SESSION (Mobile QR scanning portal)
router.get('/session/:token', async (req: Request, res: Response) => {
  const token = req.params.token;
  const ip = req.ip || req.socket.remoteAddress || 'unknown';

  if (!checkResolveRateLimit(ip)) {
    return res.status(429).json({ error: 'Terlalu banyak permintaan. Silakan tunggu sejenak.' });
  }

  if (!token || typeof token !== 'string' || token.trim().length < 10) {
    return res.status(400).json({ error: 'Token claim tidak valid.' });
  }

  try {
    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');

    const claim = await prisma.sessionClaim.findUnique({
      where: { tokenHash },
      include: {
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

    // Generate direct file URLs
    const rawStills = Array.isArray(savedFiles.rawStills)
      ? savedFiles.rawStills.map((f: string) => `/api/booth/session/${token}/file/raw/${f}`)
      : [];
    const rawVideos = Array.isArray(savedFiles.rawVideos)
      ? savedFiles.rawVideos.map((f: string) => `/api/booth/session/${token}/file/raw/${f}`)
      : [];

    // Reveal asset links only after participant registration.
    res.json({
      success: true,
      isUnlocked,
      event: claim.event,
      sessionId: metadata.sessionId,
      // Participant contact details are available only to authorized event staff.
      unlockedAt: metadata.unlockedAt,
      files: isUnlocked ? {
        stripUrl: `/api/booth/session/${token}/file/final/strip.png`,
        gifUrl: savedFiles.finalGif ? `/api/booth/session/${token}/file/final/strip.gif` : null,
        webmUrl: savedFiles.finalWebm ? `/api/booth/session/${token}/file/final/strip.webm` : null,
        rawStills,
        rawVideos,
      } : undefined,
      downloadAllUrl: isUnlocked ? `/api/booth/session/${token}/download-all` : undefined,
      message: isUnlocked
        ? 'Data diri telah terdaftar. Selamat mengunduh semua berkas!'
        : 'Isi data diri terlebih dahulu untuk membuka foto sesi Anda.',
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
    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');

    const claim = await prisma.sessionClaim.findUnique({
      where: { tokenHash },
      include: { event: true },
    });

    if (!claim) {
      return res.status(404).json({ error: 'Sesi foto tidak ditemukan.' });
    }

    if (claim.status === 'REVOKED' || claim.status === 'EXPIRED' || claim.expiresAt <= new Date()) {
      return res.status(400).json({ error: 'Tautan sesi ini sudah tidak berlaku.' });
    }

    const currentMeta = (claim.metadata as any) || {};
    const leadData = {
      name: name.trim(),
      phone: phone.trim(),
      email: email.trim().toLowerCase(),
      gender: gender.trim(),
      submittedAt: new Date().toISOString(),
    };

    const updatedMetadata = {
      ...currentMeta,
      isUnlocked: true,
      unlockedAt: new Date().toISOString(),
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
    const rawVideos = Array.isArray(savedFiles.rawVideos)
      ? savedFiles.rawVideos.map((f: string) => `/api/booth/session/${token}/file/raw/${f}`)
      : [];

    res.json({
      success: true,
      isUnlocked: true,
      message: 'Data diri berhasil disimpan! Foto Anda kini dapat diunduh.',
      lead: leadData,
      files: {
        stripUrl: `/api/booth/session/${token}/file/final/strip.png`,
        gifUrl: savedFiles.finalGif ? `/api/booth/session/${token}/file/final/strip.gif` : null,
        webmUrl: savedFiles.finalWebm ? `/api/booth/session/${token}/file/final/strip.webm` : null,
        rawStills,
        rawVideos,
      },
      downloadAllUrl: `/api/booth/session/${token}/download-all`,
    });
  } catch (err: any) {
    console.error('Error unlocking booth session:', err);
    res.status(500).json({ error: err.message });
  }
});

// 5. STREAM INDIVIDUAL SESSION FILE (Gated behind isUnlocked)
router.get('/session/:token/file/:folder/:filename', async (req: Request, res: Response) => {
  const { token, folder, filename } = req.params;

  if (folder !== 'raw' && folder !== 'final') {
    return res.status(400).json({ error: 'Invalid folder.' });
  }

  try {
    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');

    const claim = await prisma.sessionClaim.findUnique({
      where: { tokenHash },
      include: { event: true },
    });

    if (!claim) {
      return res.status(404).json({ error: 'Session not found.' });
    }

    const metadata = (claim.metadata as any) || {};

    if (claim.status === 'REVOKED' || claim.status === 'EXPIRED' || claim.expiresAt <= new Date()) {
      return res.status(410).json({ error: 'Tautan sesi sudah tidak berlaku.' });
    }
    if (!metadata.isUnlocked) {
      return res.status(403).json({ error: 'Isi data diri terlebih dahulu untuk membuka foto.' });
    }
    if (filename !== path.basename(filename) || !/^[a-zA-Z0-9_.-]+$/.test(filename)) {
      return res.status(400).json({ error: 'Nama berkas tidak valid.' });
    }
    const allowedFiles = folder === 'raw'
      ? [...(metadata.files?.rawStills || []), ...(metadata.files?.rawVideos || [])]
      : ['strip.png', ...(metadata.files?.finalGif ? ['strip.gif'] : []), ...(metadata.files?.finalWebm ? ['strip.webm'] : [])];
    if (!allowedFiles.includes(filename)) return res.status(404).json({ error: 'File not found.' });
    const safeFilename = path.basename(filename);
    const paths = getSessionStoragePaths(claim.event.slug, metadata.sessionId);
    const targetDir = folder === 'raw' ? paths.rawDir : paths.finalDir;
    const targetFilePath = path.join(targetDir, safeFilename);

    if (!fs.existsSync(targetFilePath)) {
      return res.status(404).json({ error: 'File not found.' });
    }

    // Determine MIME type
    const ext = path.extname(safeFilename).toLowerCase();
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
    fs.createReadStream(targetFilePath).pipe(res);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 6. DOWNLOAD ALL AS STREAMING ZIP (Gated behind isUnlocked)
router.get('/session/:token/download-all', async (req: Request, res: Response) => {
  const token = req.params.token;

  try {
    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');

    const claim = await prisma.sessionClaim.findUnique({
      where: { tokenHash },
      include: { event: true },
    });

    if (!claim) {
      return res.status(404).json({ error: 'Session not found.' });
    }

    const metadata = (claim.metadata as any) || {};

    if (claim.status === 'REVOKED' || claim.status === 'EXPIRED' || claim.expiresAt <= new Date()) {
      return res.status(410).json({ error: 'Tautan sesi sudah tidak berlaku.' });
    }
    if (!metadata.isUnlocked) {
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
      let csv = 'Nama Lengkap,Nomor HP/WhatsApp,Email,Jenis Kelamin,Waktu Submit,Session ID,Mode,Layout,Style\n';
      for (const lead of leads) {
        if (!lead) continue;
        const esc = (val: string) => `"${(val || '').replace(/"/g, '""')}"`;
        csv += `${esc(lead.name)},${esc(lead.phone)},${esc(lead.email)},${esc(lead.gender)},${esc(lead.submittedAt)},${esc(lead.sessionId)},${esc(lead.mode)},${esc(lead.layout)},${esc(lead.style)}\n`;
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

// 8. GET ACTIVE BOOTH SETTINGS (Used by Kiosk and Admin)
router.get('/settings', async (_req: Request, res: Response) => {
  res.json({
    success: true,
    ...activeBoothSettings,
    settings: activeBoothSettings,
  });
});

// 9. UPDATE ACTIVE BOOTH SETTINGS (Admin / Organizer)
router.put('/settings', authMiddleware, requireRole(['ADMIN']), async (req: Request, res: Response) => {
  const updates = req.body || {};

  if (updates.mode && updates.mode !== 'MODEL_1' && updates.mode !== 'MODEL_2') {
    return res.status(400).json({ error: 'Mode harus MODEL_1 atau MODEL_2.' });
  }

  const allowed = ['mode', 'captureDuration', 'stylingDuration', 'autoBurstInterval', 'defaultLayout', 'defaultStyle', 'cameraAdapter', 'printerName', 'printerCopies', 'silentPrintEnabled'];
  if (Object.keys(updates).some(key => !allowed.includes(key))) return res.status(400).json({ error: 'Pengaturan tidak dikenal.' });
  const limits: Record<string, [number, number]> = { captureDuration: [10, 600], stylingDuration: [10, 600], autoBurstInterval: [2, 30], printerCopies: [1, 10] };
  for (const [key, [min, max]] of Object.entries(limits)) {
    if (updates[key] !== undefined && (!Number.isInteger(updates[key]) || updates[key] < min || updates[key] > max)) {
      return res.status(400).json({ error: `Nilai ${key} di luar batas.` });
    }
  }
  if (updates.silentPrintEnabled !== undefined && typeof updates.silentPrintEnabled !== 'boolean') return res.status(400).json({ error: 'Pengaturan cetak tidak valid.' });
  for (const key of ['defaultLayout', 'defaultStyle', 'cameraAdapter', 'printerName']) {
    if (updates[key] !== undefined && !(key === 'printerName' && updates[key] === null) && (typeof updates[key] !== 'string' || updates[key].length > 200)) return res.status(400).json({ error: 'Pengaturan perangkat tidak valid.' });
  }
  activeBoothSettings = {
    ...activeBoothSettings,
    ...updates,
    captureDuration: Number(updates.captureDuration) || activeBoothSettings.captureDuration,
    stylingDuration: Number(updates.stylingDuration) || activeBoothSettings.stylingDuration,
    printerCopies: Math.max(1, Math.min(10, Number(updates.printerCopies) || activeBoothSettings.printerCopies)),
  };

  res.json({
    success: true,
    settings: activeBoothSettings,
    message: 'Pengaturan bilik foto berhasil diperbarui.',
  });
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
      // Raw bearer tokens cannot be reconstructed from hashes.
      return {
        id: c.id,
        sessionId: meta.sessionId || c.id,
        event: c.event,
        mode: meta.mode || 'MODEL_1',
        layout: meta.layout || '4-cut',
        style: meta.style || 'signature',
        isUnlocked: Boolean(meta.isUnlocked),
        printCount: Number(meta.printCount || 0),
        lead: meta.lead || null,
        thumbnailUrl: null,
        claimUrl: null,
        createdAt: c.createdAt,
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

