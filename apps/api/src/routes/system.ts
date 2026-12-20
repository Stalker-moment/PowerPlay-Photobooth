import { Router, Request, Response } from 'express';
import path from 'path';
import fs from 'fs';
import jwt from 'jsonwebtoken';
import { authMiddleware, requireRole, AuthRequest } from '../middleware/auth.js';
import { prisma } from '../prisma.js';
import { BACKUPS_DIR, FACE_CROPS_DIR, JWT_SECRET, WEB_ORIGIN } from '../config.js';
import { getSystemReadiness, getSystemDiagnostics, recordAuditLog } from '../services/systemService.js';
import { createSystemBackup, restoreSystemBackup } from '../services/backupRestore.js';
import {
  buildGDriveOAuthUrl,
  disconnectGDrive,
  exchangeGDriveOAuthCode,
  getDriveSyncSummary,
  getVideoAiGuardThresholds,
  requeueDriveSync,
  saveGDriveConfig,
  testGDriveConnection,
} from '../services/gdriveService.js';
import {
  cancelDriveImportJob,
  getDriveImportJob,
  listDriveImportJobs,
  startDriveFolderImportJob,
} from '../services/gdriveImporter.js';
import { getSystemResourceSnapshot } from '../services/resourceGuard.js';

function getGDriveOAuthCallbackUrl(req: Request): string {
  const proto = String(req.headers['x-forwarded-proto'] || req.protocol || 'http').split(',')[0].trim();
  const host = String(req.headers['x-forwarded-host'] || req.get('host') || 'localhost:4000').split(',')[0].trim();
  return `${proto}://${host}/api/system/gdrive/oauth/callback`;
}

const router = Router();

// 1. PUBLIC LIVENESS PROBE (GET /api/system/health or /api/health)
router.get('/health', (_req, res) => {
  res.json({
    status: 'UP',
    service: 'CAM. API',
    version: '2.4.0',
    timestamp: new Date().toISOString(),
  });
});

// 2. SERVICE READINESS PROBE (GET /api/system/ready or /api/health/ready)
router.get('/ready', async (_req, res) => {
  try {
    const readiness = await getSystemReadiness();
    const statusCode = readiness.status === 'NOT_READY' ? 503 : 200;
    res.status(statusCode).json(readiness);
  } catch (err: any) {
    res.status(503).json({
      status: 'NOT_READY',
      error: err.message,
      timestamp: new Date().toISOString(),
    });
  }
});

// 3. SYSTEM DIAGNOSTICS (Admin Only)
// Redacts all secrets and biometrics; provides disk capacity, queue lag, latency, and actionable remediations.
router.get('/diagnostics', authMiddleware, requireRole(['ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const diagnostics = await getSystemDiagnostics(
      req.user ? { userId: req.user.userId, email: req.user.email } : null,
      req.ip
    );
    res.json({
      success: true,
      diagnostics,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 4. SYSTEM AUDIT LOGS (Admin Only)
// Lists sensitive security and administrative actions with bounded log retention.
router.get('/audit-logs', authMiddleware, requireRole(['ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 50));
    const action = req.query.action as string | undefined;

    const where: any = {};
    if (action) {
      where.action = action;
    }

    const [total, logs] = await Promise.all([
      prisma.systemAuditLog.count({ where }),
      prisma.systemAuditLog.findMany({
        where,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    res.json({
      success: true,
      page,
      limit,
      total,
      totalPages: Math.ceil(total / limit),
      logs,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 5. TRIGGER BACKUP (Admin Only)
router.post('/backup', authMiddleware, requireRole(['ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const result = await createSystemBackup({
      executedBy: {
        userId: req.user?.userId,
        email: req.user?.email,
        ipAddress: req.ip,
      },
    });

    res.status(201).json({
      success: true,
      message: 'System backup created successfully.',
      backup: result,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 6. TRIGGER RESTORE (Admin Only)
router.post('/restore', authMiddleware, requireRole(['ADMIN']), async (req: AuthRequest, res: Response) => {
  const { backupFilename, backupFilePath } = req.body;
  const targetPath = backupFilePath || (backupFilename ? path.join(BACKUPS_DIR, path.basename(backupFilename)) : null);

  if (!targetPath) {
    return res.status(400).json({ error: 'Valid backupFilename or backupFilePath required.' });
  }

  try {
    const result = await restoreSystemBackup(targetPath, {
      executedBy: {
        userId: req.user?.userId,
        email: req.user?.email,
        ipAddress: req.ip,
      },
    });

    res.json({
      success: true,
      message: 'System backup restored successfully and verified for retention compliance.',
      restore: result,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 7. GOOGLE DRIVE AUTO-OFFLOAD STATUS (Organizer / Admin)
router.get('/gdrive/status', authMiddleware, requireRole(['ORGANIZER', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const callbackUrl = getGDriveOAuthCallbackUrl(req);
    const summary = await getDriveSyncSummary(callbackUrl);
    res.json({ success: true, gdrive: summary });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 7b. UPDATE GOOGLE DRIVE CONFIGURATION (Admin only — hot-reloads immediately)
router.put('/gdrive/config', authMiddleware, requireRole(['ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const {
      enabled,
      rootFolderId,
      publicLink,
      pruneOriginalPhotos,
      pruneOriginalVideos,
      apiKey,
      clientId,
      clientSecret,
      refreshToken,
      serviceAccountJson,
      videoAiGuard,
    } = req.body || {};

    await saveGDriveConfig({
      enabled,
      rootFolderId,
      publicLink,
      pruneOriginalPhotos,
      pruneOriginalVideos,
      apiKey,
      clientId,
      clientSecret,
      refreshToken,
      serviceAccountJson,
      videoAiGuard,
    });

    const summary = await getDriveSyncSummary(getGDriveOAuthCallbackUrl(req));
    res.json({
      success: true,
      message: 'Pengaturan Google Drive berhasil disimpan.',
      gdrive: summary,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Gagal menyimpan pengaturan Google Drive.' });
  }
});

// 7c. TEST GOOGLE DRIVE CONNECTION (Organizer / Admin)
router.post('/gdrive/test', authMiddleware, requireRole(['ORGANIZER', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const testResult = await testGDriveConnection();
    const summary = await getDriveSyncSummary(getGDriveOAuthCallbackUrl(req));
    res.json({
      success: true,
      test: testResult,
      gdrive: summary,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Uji koneksi Google Drive gagal.' });
  }
});

// 7d. START GOOGLE DRIVE OAUTH2 BROWSER FLOW (Admin only)
router.post('/gdrive/oauth/start', authMiddleware, requireRole(['ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const callbackUrl = getGDriveOAuthCallbackUrl(req);
    const rawReturnUrl = typeof req.body?.returnUrl === 'string' ? req.body.returnUrl.trim() : '';
    const safeReturnUrl =
      rawReturnUrl && /^https?:\/\//i.test(rawReturnUrl) ? rawReturnUrl : `${WEB_ORIGIN}/portal/settings`;

    // Optionally save clientId/clientSecret/rootFolderId passed alongside the start button
    if (req.body?.clientId || req.body?.clientSecret || req.body?.rootFolderId !== undefined) {
      await saveGDriveConfig({
        clientId: req.body?.clientId,
        clientSecret: req.body?.clientSecret,
        rootFolderId: req.body?.rootFolderId,
      });
    }

    const state = jwt.sign(
      { purpose: 'gdrive_oauth', userId: req.user!.userId, callbackUrl, returnUrl: safeReturnUrl },
      JWT_SECRET || 'dev-gdrive-state-secret',
      { expiresIn: '10m' }
    );

    const authUrl = buildGDriveOAuthUrl({ callbackUrl, state });
    res.json({ success: true, authUrl, callbackUrl });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Gagal menyiapkan OAuth2 Google Drive.' });
  }
});

// 7e. GOOGLE DRIVE OAUTH2 CALLBACK (Browser redirect from Google)
router.get('/gdrive/oauth/callback', async (req: Request, res: Response) => {
  const code = String(req.query.code || '');
  const state = String(req.query.state || '');
  const oauthError = String(req.query.error || '');

  let returnUrl = `${WEB_ORIGIN}/portal/settings`;
  let callbackUrl = getGDriveOAuthCallbackUrl(req);

  try {
    const decoded = jwt.verify(state, JWT_SECRET || 'dev-gdrive-state-secret') as {
      purpose?: string;
      callbackUrl?: string;
      returnUrl?: string;
    };
    if (decoded?.purpose !== 'gdrive_oauth') {
      throw new Error('State OAuth tidak valid.');
    }
    if (decoded.returnUrl && /^https?:\/\//i.test(decoded.returnUrl)) {
      returnUrl = decoded.returnUrl;
    }
    if (decoded.callbackUrl) {
      callbackUrl = decoded.callbackUrl;
    }
  } catch {
    const errDest = new URL(returnUrl);
    errDest.searchParams.set('gdrive_error', 'Sesi otorisasi Google Drive kedaluwarsa. Silakan ulangi dari Pengaturan.');
    return res.redirect(302, errDest.toString());
  }

  if (oauthError || !code) {
    const errDest = new URL(returnUrl);
    errDest.searchParams.set('gdrive_error', oauthError || 'Otorisasi Google Drive dibatalkan.');
    return res.redirect(302, errDest.toString());
  }

  try {
    const { email } = await exchangeGDriveOAuthCode({ code, callbackUrl });
    // Kick off background sync for already-processed photos
    void requeueDriveSync({ includeFailed: true, includeUnqueued: true }).catch(() => {});
    const okDest = new URL(returnUrl);
    okDest.searchParams.set('gdrive', 'connected');
    if (email) okDest.searchParams.set('gdrive_email', email);
    return res.redirect(302, okDest.toString());
  } catch (err: any) {
    const errDest = new URL(returnUrl);
    errDest.searchParams.set('gdrive_error', String(err?.message || 'Gagal menghubungkan Google Drive.').slice(0, 180));
    return res.redirect(302, errDest.toString());
  }
});

// 7f. DISCONNECT GOOGLE DRIVE CREDENTIALS (Admin only)
router.post('/gdrive/disconnect', authMiddleware, requireRole(['ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    await disconnectGDrive();
    const summary = await getDriveSyncSummary(getGDriveOAuthCallbackUrl(req));
    res.json({
      success: true,
      message: 'Koneksi Google Drive telah diputus.',
      gdrive: summary,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 8. TRIGGER GOOGLE DRIVE SYNC FOR UNSYNCED FACE-DETECTED MEDIA (Organizer / Admin)
router.post('/gdrive/sync-now', authMiddleware, requireRole(['ORGANIZER', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const includeFailed = req.body?.includeFailed !== false;
    const includeUnqueued = req.body?.includeUnqueued !== false;
    const eventSlug = typeof req.body?.eventSlug === 'string' && req.body.eventSlug.trim() ? req.body.eventSlug.trim() : undefined;
    const result = await requeueDriveSync({ includeFailed, includeUnqueued, eventSlug });
    const summary = await getDriveSyncSummary(getGDriveOAuthCallbackUrl(req));
    res.json({
      success: true,
      message: 'Sinkronisasi Google Drive dijalankan.',
      result,
      gdrive: summary,
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message });
  }
});

// 9. LIVE SYSTEM RESOURCE GUARD TELEMETRY (Storage, CPU, RAM + AI Queue Breakdown)
router.get('/resources', authMiddleware, requireRole(['ORGANIZER', 'ADMIN']), async (_req: AuthRequest, res: Response) => {
  try {
    const thresholds = getVideoAiGuardThresholds();
    const resources = getSystemResourceSnapshot({ thresholds });
    const [photosPending, photosProcessing, videosPending, videosProcessing] = await Promise.all([
      prisma.media.count({ where: { type: 'PHOTO', aiStatus: 'PENDING' } }),
      prisma.media.count({ where: { type: 'PHOTO', aiStatus: 'PROCESSING' } }),
      prisma.media.count({ where: { type: 'VIDEO', aiStatus: 'PENDING' } }),
      prisma.media.count({ where: { type: 'VIDEO', aiStatus: 'PROCESSING' } }),
    ]);

    res.json({
      success: true,
      resources,
      aiQueue: {
        photosPending,
        photosProcessing,
        videosPending,
        videosProcessing,
        photoPriorityActive: photosPending + photosProcessing > 0,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message || 'Gagal membaca telemetri resource server.' });
  }
});

// 10. RECURSIVE GOOGLE DRIVE FOLDER SCANNER & PHOTO-FIRST IMPORTER
router.post('/gdrive/import', authMiddleware, requireRole(['ORGANIZER', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const {
      eventSlug,
      folderUrl,
      folderId,
      includeSubfolders,
      includeVideos,
      enableVideoAiScan,
      maxVideoScanMb,
    } = req.body || {};

    if (!eventSlug || typeof eventSlug !== 'string') {
      return res.status(400).json({ error: 'Pilih acara tujuan (eventSlug) terlebih dahulu.' });
    }
    const folderInput = String(folderUrl || folderId || '').trim();
    if (!folderInput) {
      return res.status(400).json({ error: 'Tempel link atau ID folder Google Drive terlebih dahulu.' });
    }

    const job = await startDriveFolderImportJob({
      eventSlug: eventSlug.trim(),
      folderInput,
      includeSubfolders: includeSubfolders !== false,
      includeVideos: includeVideos !== false,
      enableVideoAiScan: Boolean(enableVideoAiScan),
      maxVideoScanMb: maxVideoScanMb !== undefined ? Number(maxVideoScanMb) : undefined,
      userId: req.user!.userId,
      userRole: req.user!.role,
      userEmail: req.user!.email,
    });

    await recordAuditLog('GDRIVE_FOLDER_IMPORT_START', {
      userId: req.user?.userId,
      userEmail: req.user?.email,
      ipAddress: req.ip,
      details: {
        jobId: job.id,
        eventSlug: job.eventSlug,
        rootId: job.rootId,
        options: job.options,
      },
    });

    res.status(202).json({
      success: true,
      job,
      resources: getSystemResourceSnapshot({ thresholds: getVideoAiGuardThresholds() }),
    });
  } catch (err: any) {
    res.status(400).json({ error: err.message || 'Gagal memulai scan folder Google Drive.' });
  }
});

router.get('/gdrive/import', authMiddleware, requireRole(['ORGANIZER', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const eventSlug = typeof req.query.eventSlug === 'string' && req.query.eventSlug.trim() ? req.query.eventSlug.trim() : undefined;
    const jobs = listDriveImportJobs(eventSlug);
    const resources = getSystemResourceSnapshot({ thresholds: getVideoAiGuardThresholds() });
    res.json({ success: true, jobs, resources });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/gdrive/import/:jobId', authMiddleware, requireRole(['ORGANIZER', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const job = getDriveImportJob(req.params.jobId);
    if (!job) {
      return res.status(404).json({ error: 'Job import Google Drive tidak ditemukan.' });
    }
    const resources = getSystemResourceSnapshot({ thresholds: getVideoAiGuardThresholds() });
    res.json({ success: true, job, resources });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.post('/gdrive/import/:jobId/cancel', authMiddleware, requireRole(['ORGANIZER', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const job = cancelDriveImportJob(req.params.jobId);
    if (!job) {
      return res.status(404).json({ error: 'Job import Google Drive tidak ditemukan.' });
    }
    res.json({ success: true, job });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// =========================================================================
// ADMIN FACE INDEX & IDENTIFIED PARTICIPANT SEARCH REPORT
// =========================================================================

function parsePgVector(raw: string | null | undefined): Float32Array | null {
  if (!raw || typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  const body = trimmed.startsWith('[') && trimmed.endsWith(']') ? trimmed.slice(1, -1) : trimmed;
  if (!body) return null;
  const parts = body.split(',');
  const vec = new Float32Array(parts.length);
  let normSq = 0;
  for (let i = 0; i < parts.length; i++) {
    const v = Number(parts[i]);
    if (!Number.isFinite(v)) return null;
    vec[i] = v;
    normSq += v * v;
  }
  const norm = Math.sqrt(normSq);
  if (norm <= 0) return null;
  for (let i = 0; i < vec.length; i++) {
    vec[i] /= norm;
  }
  return vec;
}

function cosineDistance(a: Float32Array, b: Float32Array): number {
  const len = Math.min(a.length, b.length);
  let dot = 0;
  for (let i = 0; i < len; i++) {
    dot += a[i] * b[i];
  }
  return Math.max(0, 1 - dot);
}

function similarityPctFromDistance(distance: number): number {
  const d = Math.max(0, distance);
  if (d <= 0.2) return Math.round(99 - (d / 0.2) * 4);
  if (d <= 0.4) return Math.round(95 - ((d - 0.2) / 0.2) * 10);
  if (d <= 0.6) return Math.round(85 - ((d - 0.4) / 0.2) * 20);
  return Math.max(5, Math.round(65 - (d - 0.6) * 100));
}

// Lists all recorded face indexes in media_faces, matched automatically against enrolled/logged-in users
// (filling Nama, Email, No. HP, Gender, NIM/Divisi & search activity report for Admin) + clustering unidentified faces.
router.get('/face-index', authMiddleware, requireRole(['ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const rawEventSlug = typeof req.query.eventSlug === 'string' ? req.query.eventSlug.trim() : '';
    const matchThreshold = Math.min(
      0.65,
      Math.max(0.25, parseFloat(String(req.query.threshold || '0.48')) || 0.48)
    );
    const clusterThreshold = Math.min(
      0.55,
      Math.max(0.25, parseFloat(String(req.query.clusterThreshold || '0.42')) || 0.42)
    );

    // 1. Events summary
    const eventsRows = await prisma.$queryRawUnsafe<
      Array<{ id: string; slug: string; title: string; faceCount: number; mediaCount: number }>
    >(`
      SELECT
        e.id,
        e.slug,
        e.title,
        COUNT(mf.id)::int AS "faceCount",
        COUNT(DISTINCT mf.media_id)::int AS "mediaCount"
      FROM events e
      LEFT JOIN media m ON m.event_id = e.id
      LEFT JOIN media_faces mf ON mf.media_id = m.id
      GROUP BY e.id, e.slug, e.title
      ORDER BY e.created_at DESC
    `);

    const targetEvent = rawEventSlug ? eventsRows.find((e) => e.slug === rawEventSlug) : null;

    // 1b. Scan existing auto-cropped face thumbnails once (O(1) lookup per faceId)
    const existingCropFiles = new Set<string>();
    try {
      if (fs.existsSync(FACE_CROPS_DIR)) {
        for (const fname of fs.readdirSync(FACE_CROPS_DIR)) {
          existingCropFiles.add(fname);
        }
      }
    } catch {}
    const getFaceCropUrl = (faceId: number): string | null =>
      existingCropFiles.has(`face_${faceId}.webp`) ? `/api/media/face-crop/${faceId}` : null;

    // 2. Enrolled users with face embeddings + participant card + audit search activity
    const enrolledUsersRaw = await prisma.$queryRawUnsafe<
      Array<{
        id: string;
        name: string;
        email: string;
        phoneNumber: string | null;
        gender: string | null;
        dateOfBirth: Date | null;
        role: string;
        avatarUrl: string | null;
        googleId: string | null;
        hasScannedFace: boolean;
        createdAt: Date;
        embeddingText: string | null;
        participantId: number | null;
        nim: string | null;
        division: string | null;
        alias: string | null;
        lanyardStatus: string | null;
      }>
    >(`
      SELECT
        u.id,
        u.name,
        u.email,
        u.phone_number AS "phoneNumber",
        u.gender,
        u.date_of_birth AS "dateOfBirth",
        u.role,
        u.avatar_url AS "avatarUrl",
        u.google_id AS "googleId",
        u.has_scanned_face AS "hasScannedFace",
        u.created_at AS "createdAt",
        u.face_embedding::text AS "embeddingText",
        pp.id AS "participantId",
        pp.nim,
        pp.division,
        pp.alias,
        pp.lanyard_status AS "lanyardStatus"
      FROM users u
      LEFT JOIN powerplay_participants pp ON pp.user_id = u.id
      WHERE u.has_scanned_face = true
         OR u.face_embedding IS NOT NULL
         OR EXISTS (SELECT 1 FROM media_faces mf WHERE mf.assigned_user_id = u.id)
         OR EXISTS (SELECT 1 FROM match_feedback mfb WHERE mfb.user_id = u.id AND mfb.feedback = 'CONFIRMED')
      ORDER BY u.created_at DESC
    `);

    // 2b. All Lanyard participants (for manual Admin face-to-Lanyard tagging & auto-matching)
    const lanyardParticipantsRaw = await prisma.$queryRawUnsafe<
      Array<{
        id: number;
        nim: string;
        alias: string | null;
        name: string;
        division: string;
        role: string;
        email: string | null;
        lanyardStatus: string;
        userId: string | null;
        embeddingText: string | null;
        hasPhoto: boolean;
        createdAt: Date;
        userPhoneNumber: string | null;
        userGender: string | null;
        userAvatarUrl: string | null;
        userEmail: string | null;
      }>
    >(`
      SELECT
        pp.id,
        pp.nim,
        pp.alias,
        pp.name,
        pp.division,
        pp.role,
        pp.email,
        pp.lanyard_status AS "lanyardStatus",
        pp.user_id AS "userId",
        pp.face_embedding::text AS "embeddingText",
        EXISTS (SELECT 1 FROM powerplay_participant_photos ppp WHERE ppp.participant_id = pp.id) AS "hasPhoto",
        pp.created_at AS "createdAt",
        u.phone_number AS "userPhoneNumber",
        u.gender AS "userGender",
        u.avatar_url AS "userAvatarUrl",
        u.email AS "userEmail"
      FROM powerplay_participants pp
      LEFT JOIN users u ON u.id = pp.user_id
      ORDER BY pp.name ASC
    `);

    const participantById = new Map<
      number,
      (typeof lanyardParticipantsRaw)[number] & { vec: Float32Array | null; photoUrl: string | null }
    >();
    const lanyardParticipants = lanyardParticipantsRaw.map((p) => {
      const photoUrl = p.hasPhoto
        ? `/api/powerplay/participants/slug/${encodeURIComponent(p.nim)}/photo`
        : p.userAvatarUrl || null;
      const entry = {
        ...p,
        vec: parsePgVector(p.embeddingText),
        photoUrl,
      };
      participantById.set(p.id, entry);
      return entry;
    });

    const userIds = enrolledUsersRaw.map((u) => u.id);
    const searchStatsMap = new Map<
      string,
      { searchCount: number; lastSearchedAt: string | null; lastLoginAt: string | null; authSource: string }
    >();

    if (userIds.length > 0) {
      const auditRows = await prisma.systemAuditLog.findMany({
        where: {
          userId: { in: userIds },
          action: {
            in: [
              'FACE_SEARCH',
              'AUTH_GOOGLE_LOGIN',
              'AUTH_LOGIN',
              'AUTH_SSO_EXCHANGE',
              'AUTH_REGISTER',
              'USER_PROFILE_UPDATE',
            ],
          },
        },
        select: { userId: true, action: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
      });

      for (const row of auditRows) {
        if (!row.userId) continue;
        let entry = searchStatsMap.get(row.userId);
        if (!entry) {
          entry = { searchCount: 0, lastSearchedAt: null, lastLoginAt: null, authSource: 'SSO / Email' };
          searchStatsMap.set(row.userId, entry);
        }
        const iso = row.createdAt.toISOString();
        if (row.action === 'FACE_SEARCH') {
          entry.searchCount += 1;
          if (!entry.lastSearchedAt) entry.lastSearchedAt = iso;
        } else if (
          row.action === 'AUTH_GOOGLE_LOGIN' ||
          row.action === 'AUTH_LOGIN' ||
          row.action === 'AUTH_SSO_EXCHANGE' ||
          row.action === 'AUTH_REGISTER'
        ) {
          if (!entry.lastLoginAt) entry.lastLoginAt = iso;
          if (row.action === 'AUTH_GOOGLE_LOGIN') entry.authSource = 'Google';
          else if (row.action === 'AUTH_SSO_EXCHANGE' && entry.authSource !== 'Google') entry.authSource = 'SSO PowerPlay';
        }
      }
    }

    const enrolledUserById = new Map<string, any>();
    const enrolledUserByParticipantId = new Map<number, any>();
    const enrolledUsers = enrolledUsersRaw.map((u) => {
      const stats = searchStatsMap.get(u.id);
      const profileComplete = Boolean(u.name?.trim() && u.email?.trim() && u.phoneNumber?.trim());
      const authSource = u.googleId
        ? 'Google'
        : stats?.authSource || (u.nim ? 'SSO / Lanyard' : 'Email');
      const linkedParticipant = u.participantId ? participantById.get(u.participantId) : undefined;
      const item = {
        ...u,
        avatarUrl: u.avatarUrl || linkedParticipant?.photoUrl || null,
        vec: parsePgVector(u.embeddingText) || linkedParticipant?.vec || null,
        searchCount: stats?.searchCount || 0,
        lastSearchedAt: stats?.lastSearchedAt || null,
        lastLoginAt: stats?.lastLoginAt || null,
        authSource,
        profileComplete,
      };
      enrolledUserById.set(u.id, item);
      if (u.participantId) enrolledUserByParticipantId.set(u.participantId, item);
      return item;
    });

    const unlinkedParticipantsWithVec = lanyardParticipants.filter(
      (p) => !enrolledUserByParticipantId.has(p.id) && p.vec !== null
    );

    // 3. Recorded media_faces (capped safely at 5000 newest detections for complete event coverage)
    const mediaFacesRaw = await prisma.$queryRawUnsafe<
      Array<{
        faceId: number;
        mediaId: number;
        videoTimestamp: number | null;
        assignedParticipantId: number | null;
        assignedUserId: string | null;
        assignedAt: Date | null;
        embeddingText: string;
        type: string;
        thumbnailUrl: string;
        previewUrl: string | null;
        originalName: string | null;
        eventId: string | null;
        eventSlug: string | null;
        eventTitle: string | null;
        createdAt: Date;
      }>
    >(
      targetEvent
        ? `
          SELECT
            mf.id AS "faceId",
            mf.media_id AS "mediaId",
            mf.video_timestamp AS "videoTimestamp",
            mf.assigned_participant_id AS "assignedParticipantId",
            mf.assigned_user_id AS "assignedUserId",
            mf.assigned_at AS "assignedAt",
            mf.embedding::text AS "embeddingText",
            m.type,
            m.thumbnail_url AS "thumbnailUrl",
            m.preview_url AS "previewUrl",
            m.original_name AS "originalName",
            m.event_id AS "eventId",
            e.slug AS "eventSlug",
            e.title AS "eventTitle",
            m.created_at AS "createdAt"
          FROM media_faces mf
          JOIN media m ON m.id = mf.media_id
          LEFT JOIN events e ON e.id = m.event_id
          WHERE m.event_id = $1
          ORDER BY m.created_at DESC, mf.id ASC
          LIMIT 5000
        `
        : `
          SELECT
            mf.id AS "faceId",
            mf.media_id AS "mediaId",
            mf.video_timestamp AS "videoTimestamp",
            mf.assigned_participant_id AS "assignedParticipantId",
            mf.assigned_user_id AS "assignedUserId",
            mf.assigned_at AS "assignedAt",
            mf.embedding::text AS "embeddingText",
            m.type,
            m.thumbnail_url AS "thumbnailUrl",
            m.preview_url AS "previewUrl",
            m.original_name AS "originalName",
            m.event_id AS "eventId",
            e.slug AS "eventSlug",
            e.title AS "eventTitle",
            m.created_at AS "createdAt"
          FROM media_faces mf
          JOIN media m ON m.id = mf.media_id
          LEFT JOIN events e ON e.id = m.event_id
          ORDER BY m.created_at DESC, mf.id ASC
          LIMIT 5000
        `,
      ...(targetEvent ? [targetEvent.id] : [])
    );

    type AppearanceItem = {
      faceId: number;
      faceCropUrl: string | null;
      manuallyAssigned: boolean;
      selfConfirmed?: boolean;
      mediaId: number;
      eventSlug: string | null;
      thumbnailUrl: string;
      previewUrl: string | null;
      originalName: string | null;
      type: string;
      similarity: number | null;
      videoTimestamp: number | null;
    };

    type MatchBucket = {
      detections: number;
      bestDistance: number;
      faceIds: number[];
      assignedFaceIds: number[];
      representativeFaceId: number | null;
      manuallyAssigned: boolean;
      selfConfirmedCount: number;
      mediaMap: Map<number, AppearanceItem>;
    };

    const userMatchesMap = new Map<string, MatchBucket>();
    const participantMatchesMap = new Map<number, MatchBucket>();

    const pushToBucket = (
      map: Map<any, MatchBucket>,
      key: any,
      mf: (typeof mediaFacesRaw)[number],
      dist: number | null,
      manual: boolean
    ) => {
      let bucket = map.get(key);
      if (!bucket) {
        bucket = {
          detections: 0,
          bestDistance: dist ?? 0,
          faceIds: [],
          assignedFaceIds: [],
          representativeFaceId: null,
          manuallyAssigned: false,
          selfConfirmedCount: 0,
          mediaMap: new Map(),
        };
        map.set(key, bucket);
      }
      bucket.detections += 1;
      bucket.faceIds.push(mf.faceId);
      if (manual) {
        bucket.manuallyAssigned = true;
        bucket.assignedFaceIds.push(mf.faceId);
      }
      const cropUrl = getFaceCropUrl(mf.faceId);
      if (cropUrl && !bucket.representativeFaceId) {
        bucket.representativeFaceId = mf.faceId;
      }
      if (dist !== null && dist < bucket.bestDistance) {
        bucket.bestDistance = dist;
      }
      const sim = manual ? 100 : dist !== null ? similarityPctFromDistance(dist) : null;
      const existingApp = bucket.mediaMap.get(mf.mediaId);
      if (!existingApp || (existingApp.similarity ?? 0) < (sim ?? 0) || (!existingApp.faceCropUrl && cropUrl)) {
        bucket.mediaMap.set(mf.mediaId, {
          faceId: mf.faceId,
          faceCropUrl: cropUrl,
          manuallyAssigned: manual,
          mediaId: mf.mediaId,
          eventSlug: mf.eventSlug,
          thumbnailUrl: mf.thumbnailUrl,
          previewUrl: mf.previewUrl,
          originalName: mf.originalName,
          type: mf.type,
          similarity: sim,
          videoTimestamp: mf.videoTimestamp,
        });
      }
    };

    const unmatchedFaces: Array<{
      face: (typeof mediaFacesRaw)[number];
      vec: Float32Array;
    }> = [];

    const uniqueMediaIds = new Set<number>();

    for (const mf of mediaFacesRaw) {
      uniqueMediaIds.add(mf.mediaId);

      // Priority 1: Admin Manual Lanyard/User Tagging
      if (mf.assignedUserId && enrolledUserById.has(mf.assignedUserId)) {
        pushToBucket(userMatchesMap, mf.assignedUserId, mf, 0, true);
        continue;
      }
      if (mf.assignedParticipantId) {
        const linkedUser = enrolledUserByParticipantId.get(mf.assignedParticipantId);
        if (linkedUser) {
          pushToBucket(userMatchesMap, linkedUser.id, mf, 0, true);
          continue;
        }
        if (participantById.has(mf.assignedParticipantId)) {
          pushToBucket(participantMatchesMap, mf.assignedParticipantId, mf, 0, true);
          continue;
        }
      }

      const vec = parsePgVector(mf.embeddingText);
      if (!vec) continue;

      // Priority 2: Automatic Cosine Similarity Match against enrolled Users & Lanyard Participants
      let bestUserId: string | null = null;
      let bestParticipantId: number | null = null;
      let bestDist = Infinity;

      for (const u of enrolledUsers) {
        if (!u.vec) continue;
        const d = cosineDistance(vec, u.vec);
        if (d < bestDist) {
          bestDist = d;
          bestUserId = u.id;
          bestParticipantId = null;
        }
      }

      for (const p of unlinkedParticipantsWithVec) {
        if (!p.vec) continue;
        const d = cosineDistance(vec, p.vec);
        if (d < bestDist) {
          bestDist = d;
          bestUserId = null;
          bestParticipantId = p.id;
        }
      }

      if (bestUserId && bestDist <= matchThreshold) {
        pushToBucket(userMatchesMap, bestUserId, mf, bestDist, false);
      } else if (bestParticipantId && bestDist <= matchThreshold) {
        pushToBucket(participantMatchesMap, bestParticipantId, mf, bestDist, false);
      } else {
        unmatchedFaces.push({ face: mf, vec });
      }
    }

    // Priority 3: Include User Self-Confirmed photos ("Ada Anda di foto ini? -> Ya")
    const confirmedFeedbacks = await prisma.matchFeedback.findMany({
      where: {
        feedback: 'CONFIRMED',
        ...(targetEvent ? { eventId: targetEvent.id } : {}),
      },
      include: {
        media: {
          select: {
            id: true,
            type: true,
            thumbnailUrl: true,
            previewUrl: true,
            originalName: true,
            event: { select: { slug: true } },
          },
        },
      },
      orderBy: { createdAt: 'desc' },
      take: 1500,
    });

    for (const fb of confirmedFeedbacks) {
      if (!enrolledUserById.has(fb.userId) || !fb.media) continue;
      let bucket = userMatchesMap.get(fb.userId);
      if (!bucket) {
        bucket = {
          detections: 0,
          bestDistance: 0,
          faceIds: [],
          assignedFaceIds: [],
          representativeFaceId: null,
          manuallyAssigned: false,
          selfConfirmedCount: 0,
          mediaMap: new Map(),
        };
        userMatchesMap.set(fb.userId, bucket);
      }
      bucket.selfConfirmedCount += 1;
      const existingApp = bucket.mediaMap.get(fb.mediaId);
      if (existingApp) {
        existingApp.selfConfirmed = true;
        existingApp.similarity = 100;
      } else {
        bucket.mediaMap.set(fb.mediaId, {
          faceId: 0,
          faceCropUrl: null,
          manuallyAssigned: false,
          selfConfirmed: true,
          mediaId: fb.media.id,
          eventSlug: fb.media.event?.slug || null,
          thumbnailUrl: fb.media.thumbnailUrl,
          previewUrl: fb.media.previewUrl,
          originalName: fb.media.originalName,
          type: fb.media.type,
          similarity: 100,
          videoTimestamp: null,
        });
      }
    }

    // Cluster unidentified recorded faces by centroid cosine distance
    type UnidentifiedCluster = {
      centroid: Float32Array;
      count: number;
      faceIds: number[];
      representativeFaceId: number | null;
      mediaMap: Map<number, AppearanceItem>;
    };
    const unidentifiedClusters: UnidentifiedCluster[] = [];

    for (const item of unmatchedFaces) {
      let bestCluster: UnidentifiedCluster | null = null;
      let bestDist = Infinity;
      for (const cl of unidentifiedClusters) {
        const d = cosineDistance(item.vec, cl.centroid);
        if (d < bestDist) {
          bestDist = d;
          bestCluster = cl;
        }
      }
      const cropUrl = getFaceCropUrl(item.face.faceId);
      if (bestCluster && bestDist <= clusterThreshold) {
        // Update running normalized centroid
        const n = bestCluster.count;
        let normSq = 0;
        for (let i = 0; i < bestCluster.centroid.length; i++) {
          const updated = (bestCluster.centroid[i] * n + item.vec[i]) / (n + 1);
          bestCluster.centroid[i] = updated;
          normSq += updated * updated;
        }
        const norm = Math.sqrt(normSq) || 1;
        for (let i = 0; i < bestCluster.centroid.length; i++) {
          bestCluster.centroid[i] /= norm;
        }
        bestCluster.count += 1;
        bestCluster.faceIds.push(item.face.faceId);
        if (cropUrl && !bestCluster.representativeFaceId) {
          bestCluster.representativeFaceId = item.face.faceId;
        }
        if (!bestCluster.mediaMap.has(item.face.mediaId)) {
          bestCluster.mediaMap.set(item.face.mediaId, {
            faceId: item.face.faceId,
            faceCropUrl: cropUrl,
            manuallyAssigned: false,
            mediaId: item.face.mediaId,
            eventSlug: item.face.eventSlug,
            thumbnailUrl: item.face.thumbnailUrl,
            previewUrl: item.face.previewUrl,
            originalName: item.face.originalName,
            type: item.face.type,
            similarity: similarityPctFromDistance(bestDist),
            videoTimestamp: item.face.videoTimestamp,
          });
        }
      } else {
        const centroid = new Float32Array(item.vec);
        const mediaMap = new Map<number, AppearanceItem>();
        mediaMap.set(item.face.mediaId, {
          faceId: item.face.faceId,
          faceCropUrl: cropUrl,
          manuallyAssigned: false,
          mediaId: item.face.mediaId,
          eventSlug: item.face.eventSlug,
          thumbnailUrl: item.face.thumbnailUrl,
          previewUrl: item.face.previewUrl,
          originalName: item.face.originalName,
          type: item.face.type,
          similarity: null,
          videoTimestamp: item.face.videoTimestamp,
        });
        unidentifiedClusters.push({
          centroid,
          count: 1,
          faceIds: [item.face.faceId],
          representativeFaceId: cropUrl ? item.face.faceId : null,
          mediaMap,
        });
      }
    }

    // Build unified report records
    const records: Array<any> = [];

    for (const u of enrolledUsers) {
      const match = userMatchesMap.get(u.id);
      const appearances = match
        ? Array.from(match.mediaMap.values()).sort((a, b) => (b.similarity ?? 0) - (a.similarity ?? 0))
        : [];
      const hasSearchedOrCompleted = u.searchCount > 0 || u.profileComplete;

      if (appearances.length === 0 && !hasSearchedOrCompleted && !u.googleId) {
        continue;
      }

      const status =
        u.searchCount > 0 || u.profileComplete
          ? 'IDENTIFIED_SEARCHED'
          : 'IDENTIFIED_REGISTERED';

      const repFaceId = match?.representativeFaceId ?? match?.faceIds[0] ?? null;

      records.push({
        clusterId: `user:${u.id}`,
        status,
        label: u.name,
        faceIds: (match?.faceIds || []).slice(0, 250),
        assignedFaceIds: (match?.assignedFaceIds || []).slice(0, 250),
        representativeFaceId: repFaceId,
        faceCropUrl: repFaceId ? getFaceCropUrl(repFaceId) : null,
        manuallyAssigned: Boolean(match?.manuallyAssigned),
        selfConfirmedCount: match?.selfConfirmedCount || 0,
        participantId: u.participantId || null,
        faceDetectionsCount: match?.detections || 0,
        matchedPhotosCount: appearances.length,
        bestSimilarity: match
          ? match.manuallyAssigned
            ? 100
            : similarityPctFromDistance(match.bestDistance)
          : null,
        representativeMedia: appearances[0] || null,
        appearances: appearances.slice(0, 60),
        user: {
          id: u.id,
          name: u.name,
          email: u.email,
          phoneNumber: u.phoneNumber,
          gender: u.gender,
          dateOfBirth: u.dateOfBirth ? u.dateOfBirth.toISOString() : null,
          role: u.role,
          avatarUrl: u.avatarUrl,
          authSource: u.authSource,
          googleConnected: Boolean(u.googleId),
          hasScannedFace: u.hasScannedFace,
          createdAt: u.createdAt.toISOString(),
          nim: u.nim,
          division: u.division,
          alias: u.alias,
          lanyardStatus: u.lanyardStatus,
          searchCount: u.searchCount,
          lastSearchedAt: u.lastSearchedAt,
          lastLoginAt: u.lastLoginAt,
          profileComplete: u.profileComplete,
        },
      });
    }

    // Lanyard-only matched or manually tagged participants (no CAM user login yet)
    for (const [pid, match] of participantMatchesMap.entries()) {
      const p = participantById.get(pid);
      if (!p) continue;
      const appearances = Array.from(match.mediaMap.values()).sort(
        (a, b) => (b.similarity ?? 0) - (a.similarity ?? 0)
      );
      const repFaceId = match.representativeFaceId ?? match.faceIds[0] ?? null;
      records.push({
        clusterId: `participant:${p.id}`,
        status: 'IDENTIFIED_REGISTERED',
        label: p.name,
        faceIds: match.faceIds.slice(0, 250),
        assignedFaceIds: match.assignedFaceIds.slice(0, 250),
        representativeFaceId: repFaceId,
        faceCropUrl: repFaceId ? getFaceCropUrl(repFaceId) : null,
        manuallyAssigned: match.manuallyAssigned,
        participantId: p.id,
        faceDetectionsCount: match.detections,
        matchedPhotosCount: appearances.length,
        bestSimilarity: match.manuallyAssigned ? 100 : similarityPctFromDistance(match.bestDistance),
        representativeMedia: appearances[0] || null,
        appearances: appearances.slice(0, 60),
        user: {
          id: `lanyard:${p.id}`,
          name: p.name,
          email: p.email || p.userEmail || '—',
          phoneNumber: p.userPhoneNumber || null,
          gender: p.userGender || null,
          dateOfBirth: null,
          role: p.role || 'PESERTA',
          avatarUrl: p.photoUrl,
          authSource: match.manuallyAssigned ? 'Lanyard (Manual)' : 'Data Lanyard',
          googleConnected: false,
          hasScannedFace: Boolean(p.vec),
          createdAt: p.createdAt.toISOString(),
          nim: p.nim,
          division: p.division,
          alias: p.alias,
          lanyardStatus: p.lanyardStatus,
          searchCount: 0,
          lastSearchedAt: null,
          lastLoginAt: null,
          profileComplete: false,
        },
      });
    }

    // Sort unidentified clusters by appearance count desc
    unidentifiedClusters.sort((a, b) => b.mediaMap.size - a.mediaMap.size || b.count - a.count);
    unidentifiedClusters.forEach((cl, idx) => {
      const appearances = Array.from(cl.mediaMap.values());
      const repFaceId = cl.representativeFaceId ?? cl.faceIds[0] ?? null;
      records.push({
        clusterId: `unidentified:${idx + 1}`,
        status: 'UNIDENTIFIED',
        label: `Wajah Terindeks #${idx + 1}`,
        faceIds: cl.faceIds.slice(0, 250),
        assignedFaceIds: [],
        representativeFaceId: repFaceId,
        faceCropUrl: repFaceId ? getFaceCropUrl(repFaceId) : null,
        manuallyAssigned: false,
        participantId: null,
        faceDetectionsCount: cl.count,
        matchedPhotosCount: appearances.length,
        bestSimilarity: null,
        representativeMedia: appearances[0] || null,
        appearances: appearances.slice(0, 40),
        user: null,
      });
    });

    const statusRank: Record<string, number> = {
      IDENTIFIED_SEARCHED: 0,
      IDENTIFIED_REGISTERED: 1,
      UNIDENTIFIED: 2,
    };
    records.sort((a, b) => {
      const rDiff = (statusRank[a.status] ?? 9) - (statusRank[b.status] ?? 9);
      if (rDiff !== 0) return rDiff;
      return b.matchedPhotosCount - a.matchedPhotosCount || b.faceDetectionsCount - a.faceDetectionsCount;
    });

    const identifiedRecords = records.filter((r) => r.user !== null);
    const searchedWithProfile = identifiedRecords.filter(
      (r) => r.status === 'IDENTIFIED_SEARCHED'
    );

    res.json({
      success: true,
      threshold: matchThreshold,
      clusterThreshold,
      eventSlug: targetEvent?.slug || null,
      summary: {
        totalRecordedFaces: mediaFacesRaw.length,
        totalMediaWithFaces: uniqueMediaIds.size,
        totalUniqueClusters: records.length,
        identifiedPersonsCount: identifiedRecords.length,
        identifiedWithProfileCount: searchedWithProfile.length,
        searchedUsersCount: identifiedRecords.filter((r) => (r.user?.searchCount || 0) > 0).length,
        unidentifiedClustersCount: unidentifiedClusters.length,
        totalEnrolledUsers: enrolledUsers.length,
        faceCropsAvailableCount: existingCropFiles.size,
      },
      events: eventsRows,
      lanyardParticipants: lanyardParticipants.map((p) => ({
        id: p.id,
        nim: p.nim,
        alias: p.alias,
        name: p.name,
        division: p.division,
        role: p.role,
        email: p.email || p.userEmail || null,
        lanyardStatus: p.lanyardStatus,
        userId: p.userId,
        hasPhoto: p.hasPhoto,
        hasFaceEmbedding: Boolean(p.vec),
        photoUrl: p.photoUrl,
      })),
      records,
    });
  } catch (err: any) {
    console.error('Error building admin face index report:', err);
    res.status(500).json({ error: err.message || 'Gagal memuat laporan indeks wajah.' });
  }
});

// 11b. Admin Manual Lanyard Tagging: Assign recorded media_faces to a Lanyard participant
router.post('/face-index/assign', authMiddleware, requireRole(['ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const rawFaceIds = Array.isArray(req.body?.faceIds) ? req.body.faceIds : [];
    const faceIds = Array.from(
      new Set(
        rawFaceIds
          .map((v: unknown) => parseInt(String(v), 10))
          .filter((n: number) => Number.isInteger(n) && n > 0)
      )
    ).slice(0, 500) as number[];
    const participantId = parseInt(String(req.body?.participantId || ''), 10);
    const syncEmbedding = req.body?.syncEmbedding !== false;

    if (faceIds.length === 0) {
      return res.status(400).json({ error: 'Pilih minimal satu indeks wajah untuk ditandai.' });
    }
    if (!Number.isInteger(participantId) || participantId <= 0) {
      return res.status(400).json({ error: 'Pilih peserta Lanyard yang valid.' });
    }

    const participant = await prisma.powerplayParticipant.findUnique({
      where: { id: participantId },
      select: {
        id: true,
        nim: true,
        name: true,
        division: true,
        email: true,
        lanyardStatus: true,
        userId: true,
      },
    });
    if (!participant) {
      return res.status(404).json({ error: 'Data peserta Lanyard tidak ditemukan.' });
    }

    let resolvedUserId: string | null = participant.userId || null;
    if (!resolvedUserId && participant.email) {
      const existingUser = await prisma.user.findUnique({
        where: { email: participant.email.trim().toLowerCase() },
        select: { id: true },
      });
      if (existingUser) {
        const alreadyLinkedElsewhere = await prisma.powerplayParticipant.findFirst({
          where: { userId: existingUser.id, id: { not: participant.id } },
          select: { id: true },
        });
        if (!alreadyLinkedElsewhere) {
          await prisma.powerplayParticipant.update({
            where: { id: participant.id },
            data: { userId: existingUser.id },
          });
          resolvedUserId = existingUser.id;
        }
      }
    }

    await prisma.$executeRawUnsafe(
      `
        UPDATE media_faces
        SET assigned_participant_id = $1,
            assigned_user_id = $2,
            assigned_at = NOW()
        WHERE id = ANY($3::int[])
      `,
      participant.id,
      resolvedUserId,
      faceIds
    );

    let embeddingSynced = false;
    if (syncEmbedding) {
      const faceVecRows = await prisma.$queryRawUnsafe<Array<{ embeddingText: string }>>(
        `SELECT embedding::text AS "embeddingText" FROM media_faces WHERE id = ANY($1::int[])`,
        faceIds
      );
      const parsedVecs = faceVecRows
        .map((r) => parsePgVector(r.embeddingText))
        .filter((v): v is Float32Array => v !== null && v.length > 0);

      if (parsedVecs.length > 0) {
        const dims = parsedVecs[0].length;
        const mean = new Float32Array(dims);
        for (const v of parsedVecs) {
          if (v.length !== dims) continue;
          for (let i = 0; i < dims; i++) mean[i] += v[i];
        }
        let normSq = 0;
        for (let i = 0; i < dims; i++) {
          mean[i] /= parsedVecs.length;
          normSq += mean[i] * mean[i];
        }
        const norm = Math.sqrt(normSq) || 1;
        const vecStr = `[${Array.from(mean, (x) => (x / norm).toFixed(6)).join(',')}]`;

        await prisma.$executeRawUnsafe(
          `
            UPDATE powerplay_participants
            SET face_embedding = COALESCE(face_embedding, $1::vector)
            WHERE id = $2
          `,
          vecStr,
          participant.id
        );

        if (resolvedUserId) {
          await prisma.$executeRawUnsafe(
            `
              UPDATE users
              SET face_embedding = COALESCE(face_embedding, $1::vector),
                  has_scanned_face = true
              WHERE id = $2
            `,
            vecStr,
            resolvedUserId
          );
        }
        embeddingSynced = true;
      }
    }

    await recordAuditLog('ADMIN_FACE_ASSIGN', {
      userId: req.user?.userId,
      userEmail: req.user?.email,
      ipAddress: req.ip,
      details: {
        participantId: participant.id,
        participantNim: participant.nim,
        participantName: participant.name,
        faceIdsCount: faceIds.length,
        embeddingSynced,
      },
      status: 'SUCCESS',
    });

    res.json({
      success: true,
      assignedCount: faceIds.length,
      embeddingSynced,
      participant: {
        id: participant.id,
        nim: participant.nim,
        name: participant.name,
        division: participant.division,
        email: participant.email,
        lanyardStatus: participant.lanyardStatus,
        userId: resolvedUserId,
      },
    });
  } catch (err: any) {
    console.error('Error assigning face index to lanyard participant:', err);
    res.status(500).json({ error: err.message || 'Gagal menandai wajah ke data Lanyard.' });
  }
});

// 11c. Admin Unassign Manual Face Tagging
router.post('/face-index/unassign', authMiddleware, requireRole(['ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const rawFaceIds = Array.isArray(req.body?.faceIds) ? req.body.faceIds : [];
    const faceIds = Array.from(
      new Set(
        rawFaceIds
          .map((v: unknown) => parseInt(String(v), 10))
          .filter((n: number) => Number.isInteger(n) && n > 0)
      )
    ).slice(0, 500) as number[];

    if (faceIds.length === 0) {
      return res.status(400).json({ error: 'faceIds wajib diisi.' });
    }

    await prisma.$executeRawUnsafe(
      `
        UPDATE media_faces
        SET assigned_participant_id = NULL,
            assigned_user_id = NULL,
            assigned_at = NULL
        WHERE id = ANY($1::int[])
      `,
      faceIds
    );

    await recordAuditLog('ADMIN_FACE_UNASSIGN', {
      userId: req.user?.userId,
      userEmail: req.user?.email,
      ipAddress: req.ip,
      details: { faceIdsCount: faceIds.length },
      status: 'SUCCESS',
    });

    res.json({ success: true, unassignedCount: faceIds.length });
  } catch (err: any) {
    console.error('Error unassigning manual face tag:', err);
    res.status(500).json({ error: err.message || 'Gagal melepas tautan manual wajah.' });
  }
});

export default router;

