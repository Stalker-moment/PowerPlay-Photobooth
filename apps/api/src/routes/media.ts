import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { Readable } from 'stream';
import { pipeline } from 'stream/promises';
import { spawn } from 'child_process';
import busboy from 'busboy';
import { randomUUID } from 'crypto';
import { prisma } from '../prisma.js';
import { ORIGINALS_DIR, PREVIEWS_DIR, THUMBNAILS_DIR, FACE_CROPS_DIR, CHUNKS_DIR, GDRIVE_API_BASE, INTERNAL_API_SECRET } from '../config.js';
import { processPhotoMedia, processVideoMedia } from '../services/storage.js';
import {
  getGDriveReadCredentials,
  isGDriveConfigured,
  resolveOriginalDiskFile,
  syncMediaItemToDrive,
} from '../services/gdriveService.js';
import { cleanupStagedDriveVideo, stageDriveVideoForAi } from '../services/gdriveImporter.js';
import { authMiddleware, optionalAuth, requireRole, AuthRequest } from '../middleware/auth.js';
import { checkEventAccess } from './events.js';
import { computeSimilarityScore as computeSimilarityScoreShared, fetchMergedPersonalMedia } from '../services/personalMediaService.js';

const router = Router();

export const computeSimilarityScore = computeSimilarityScoreShared;
export const computeArcFaceConfidence = computeSimilarityScoreShared;

// Helper to check if a media item belongs to a private event and whether caller is authorized
export async function checkMediaAccess(filename: string, reqUser?: { userId: string; role: string }, providedKey?: string) {
  const media = await prisma.media.findFirst({
    where: {
      OR: [
        { thumbnailUrl: { contains: filename } },
        { previewUrl: { contains: filename } },
      ],
    },
    include: { event: true },
  });

  if (!media?.event) return true;
  const access = await checkEventAccess(media.event as any, reqUser, providedKey);
  return access.allowed;
}

// 1. Bulk Media Upload (Requires ORGANIZER or ADMIN)
router.post('/upload', authMiddleware, requireRole(['ORGANIZER', 'ADMIN']), (req: AuthRequest, res: Response) => {
  if (!req.headers['content-type']?.includes('multipart/form-data')) {
    return res.status(400).json({ error: 'Multipart form-data required.' });
  }

  const bb = busboy({
    headers: req.headers,
    limits: {
      fileSize: 3 * 1024 * 1024 * 1024, // 3GB max per video file
    },
  });

  const uploadPromises: Promise<any>[] = [];

  bb.on('file', (_name, fileStream, info) => {
    const { filename, mimeType } = info;
    const safeFilename = filename || `file-${Date.now()}`;
    const ext = path.extname(safeFilename).toLowerCase() || '.bin';
    const baseId = `${Date.now()}-${randomUUID().slice(0, 8)}`;
    const originalFilename = `${baseId}${ext}`;
    const originalFilePath = path.join(ORIGINALS_DIR, originalFilename);

    const isVideo = mimeType.startsWith('video/') || ['.mp4', '.mov', '.avi', '.mkv', '.webm'].includes(ext);
    const mediaType = isVideo ? 'VIDEO' : 'PHOTO';
    const priority = isVideo ? 2 : 1;

    const writeStream = fs.createWriteStream(originalFilePath);

    const filePromise = new Promise(async (resolve, reject) => {
      fileStream.pipe(writeStream);

      writeStream.on('finish', async () => {
        try {
          let urls: { previewUrl: string; thumbnailUrl: string };

          if (mediaType === 'PHOTO') {
            urls = await processPhotoMedia(originalFilePath, baseId);
          } else {
            urls = await processVideoMedia(originalFilePath, originalFilename, baseId);
          }

          const standaloneExpiresAt = new Date();
          standaloneExpiresAt.setDate(standaloneExpiresAt.getDate() + 30); // 30 days max retention
          const isBooth = req.headers['x-booth-media'] === 'true' || req.query.isBooth === 'true';

          // Insert PENDING record into PostgreSQL
          const origStat = fs.statSync(originalFilePath);
          const record = await prisma.media.create({
            data: {
              type: mediaType,
              thumbnailUrl: urls.thumbnailUrl,
              previewUrl: urls.previewUrl,
              originalFilename,
              originalName: safeFilename,
              originalMimeType: mimeType || null,
              originalSize: origStat.size,
              driveSyncStatus: isGDriveConfigured() ? 'PENDING' : 'NONE',
              aiStatus: 'PENDING',
              priority,
              ownerUserId: req.user?.userId || null,
              isBoothMedia: isBooth,
              expiresAt: standaloneExpiresAt,
            },
          });

          resolve(record);
        } catch (err) {
          console.error(`Error processing media file ${filename}:`, err);
          reject(err);
        }
      });

      writeStream.on('error', (err) => reject(err));
      fileStream.on('error', (err) => reject(err));
    });

    uploadPromises.push(filePromise);
  });

  bb.on('finish', async () => {
    try {
      const results = await Promise.all(uploadPromises);
      res.status(201).json({
        success: true,
        count: results.length,
        items: results,
      });
    } catch (err: any) {
      console.error('Error during bulk media upload:', err);
      res.status(500).json({ error: err.message || 'Media upload failed' });
    }
  });

  bb.on('error', (err) => {
    console.error('Busboy upload stream error:', err);
    res.status(500).json({ error: 'Upload stream error' });
  });

  req.pipe(bb);
});

// 2. All Public Event Media (Excludes private event media unless owner/admin)
router.get('/all', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 40));
    const skip = (page - 1) * limit;
    const type = req.query.type as string | undefined;

    const callerId = req.user?.userId;
    const isAdmin = req.user?.role === 'ADMIN';

    const whereClause: any = {
      OR: [
        { eventId: null },
        { event: { isPublic: true } },
        ...(callerId && !isAdmin ? [{ event: { organizerId: callerId } }] : []),
        ...(isAdmin ? [{ event: { isPublic: false } }] : []),
      ],
    };

    if (type === 'PHOTO' || type === 'VIDEO') {
      whereClause.type = type;
    }

    const [total, items] = await Promise.all([
      prisma.media.count({ where: whereClause }),
      prisma.media.findMany({
        where: whereClause,
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
    ]);

    let favSet = new Set<number>();
    if (callerId && items.length > 0) {
      const favs = await prisma.userFavorite.findMany({
        where: { userId: callerId, mediaId: { in: items.map((m) => m.id) } },
        select: { mediaId: true },
      });
      favSet = new Set(favs.map((f) => f.mediaId));
    }

    res.json({
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      items: items.map((m) => ({
        ...m,
        isFavorited: favSet.has(m.id),
      })),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 2b. User Favorites List (Authenticated & Paginated)
router.get('/favorites', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const page = Math.max(1, parseInt(req.query.page as string) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 40));
    const skip = (page - 1) * limit;

    const [total, favorites] = await Promise.all([
      prisma.userFavorite.count({ where: { userId: req.user!.userId } }),
      prisma.userFavorite.findMany({
        where: { userId: req.user!.userId },
        include: {
          media: {
            include: {
              event: {
                select: { id: true, slug: true, title: true, isPublic: true, accessMode: true },
              },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        skip,
        take: limit,
      }),
    ]);

    res.json({
      success: true,
      total,
      page,
      limit,
      totalPages: Math.ceil(total / limit),
      items: favorites.map((f) => ({
        ...f.media,
        favoriteId: f.id,
        favoritedAt: f.createdAt,
        isFavorited: true,
      })),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 2c. Add to Favorites (Checks permission on private event media)
router.post('/:id/favorite', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const mediaId = Number(req.params.id);
    if (isNaN(mediaId) || mediaId <= 0) {
      return res.status(400).json({ error: 'Valid media ID required.' });
    }

    const media = await prisma.media.findUnique({
      where: { id: mediaId },
      include: { event: true },
    });

    if (!media) {
      return res.status(404).json({ error: 'Media not found.' });
    }

    // Permission check: cannot favorite private media without access
    const allowed = await checkMediaAccess(media.thumbnailUrl, req.user);
    if (!allowed) {
      return res.status(403).json({
        error: 'Forbidden: You do not have permission to favorite media from this private event.',
      });
    }

    const fav = await prisma.userFavorite.upsert({
      where: { userId_mediaId: { userId: req.user!.userId, mediaId } },
      create: { userId: req.user!.userId, mediaId },
      update: {},
    });

    res.json({ success: true, favorited: true, favorite: fav });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 2d. Remove from Favorites
router.delete('/:id/favorite', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const mediaId = Number(req.params.id);
    if (isNaN(mediaId) || mediaId <= 0) {
      return res.status(400).json({ error: 'Valid media ID required.' });
    }

    await prisma.userFavorite.deleteMany({
      where: { userId: req.user!.userId, mediaId },
    });

    res.json({ success: true, favorited: false });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 2e. Submit Match Feedback ("This is me" / "Not me")
// Important: Submitting feedback does NOT infer media ownership or silently train models.
router.post('/:id/feedback', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const mediaId = Number(req.params.id);
    const { feedback } = req.body;

    if (isNaN(mediaId) || mediaId <= 0) {
      return res.status(400).json({ error: 'Valid media ID required.' });
    }

    if (!feedback || !['CONFIRMED', 'REJECTED'].includes(feedback)) {
      return res.status(400).json({
        error: 'Invalid feedback value. Must be either CONFIRMED ("This is me") or REJECTED ("Not me").',
      });
    }

    const media = await prisma.media.findUnique({
      where: { id: mediaId },
      include: { event: true },
    });

    if (!media) {
      return res.status(404).json({ error: 'Media not found.' });
    }

    // Permission check: cannot submit feedback on private event media without authorized access
    const accessKey = (req.query.accessKey as string) || (req.headers['x-event-key'] as string);
    const allowed = await checkMediaAccess(media.thumbnailUrl, req.user, accessKey);
    if (!allowed) {
      return res.status(403).json({
        error: 'Forbidden: You do not have permission to access or provide feedback on this private event media.',
      });
    }

    // Compute raw distance if face embeddings exist
    const rawMatch = await prisma.$queryRawUnsafe<any[]>(
      `
      SELECT MIN(mf.embedding <=> u.face_embedding) AS dist
      FROM media_faces mf
      JOIN users u ON u.id = $1
      WHERE mf.media_id = $2 AND u.face_embedding IS NOT NULL
      `,
      req.user!.userId,
      mediaId
    );

    const distance = rawMatch.length > 0 && rawMatch[0]?.dist !== null ? Number(rawMatch[0].dist) : null;
    const similarityScore = distance !== null ? computeSimilarityScore(distance) : null;

    const record = await prisma.matchFeedback.upsert({
      where: {
        userId_mediaId: { userId: req.user!.userId, mediaId },
      },
      create: {
        userId: req.user!.userId,
        mediaId,
        eventId: media.eventId,
        feedback,
        similarityScore,
        distance,
      },
      update: {
        feedback,
        similarityScore,
        distance,
        updatedAt: new Date(),
      },
    });

    res.json({
      success: true,
      message: feedback === 'CONFIRMED' ? 'Match confirmed by participant.' : 'Match rejected by participant.',
      feedback: {
        id: record.id,
        mediaId: record.mediaId,
        feedback: record.feedback,
        similarityScore: record.similarityScore,
        createdAt: record.createdAt,
        updatedAt: record.updatedAt,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 2f. Delete Match Feedback (Reverts to unconfirmed/neutral state)
router.delete('/:id/feedback', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const mediaId = Number(req.params.id);
    if (isNaN(mediaId) || mediaId <= 0) {
      return res.status(400).json({ error: 'Valid media ID required.' });
    }

    await prisma.matchFeedback.deleteMany({
      where: { userId: req.user!.userId, mediaId },
    });

    res.json({ success: true, message: 'Match feedback cleared.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 2g. Get Current User's Match Feedback for a Media Item
router.get('/:id/feedback', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const mediaId = Number(req.params.id);
    if (isNaN(mediaId) || mediaId <= 0) {
      return res.status(400).json({ error: 'Valid media ID required.' });
    }

    const record = await prisma.matchFeedback.findUnique({
      where: { userId_mediaId: { userId: req.user!.userId, mediaId } },
    });

    res.json({
      success: true,
      mediaId,
      feedback: record?.feedback || null,
      similarityScore: record?.similarityScore || null,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 3. Global Personal Gallery: Authenticated & Session Derived
router.get('/my-media', authMiddleware, async (req: AuthRequest, res: Response) => {
  const sensitivity = parseFloat((req.query.sensitivity as string) || '0.50');
  const userId = req.user!.userId;

  try {
    const result = await fetchMergedPersonalMedia({
      userId,
      sensitivity,
      strictConsent: false,
      includeRoleInUser: true,
    });
    res.status(result.status).json(result.body);
  } catch (err: any) {
    console.error('Error in /my-media query:', err);
    res.status(500).json({ error: err.message });
  }
});

// 4. Serve Thumbnail WebP (Checks private event permissions)
router.get('/thumbnail/:filename', optionalAuth, async (req: AuthRequest, res: Response) => {
  const filename = path.basename(req.params.filename);
  const filePath = path.join(THUMBNAILS_DIR, filename);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Thumbnail not found' });
  }

  const accessKey = (req.query.accessKey as string) || (req.headers['x-event-key'] as string);
  const isAllowed = await checkMediaAccess(filename, req.user, accessKey);
  if (!isAllowed) {
    return res.status(403).json({ error: 'Access denied: private event media.' });
  }

  res.setHeader('Content-Type', 'image/webp');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  fs.createReadStream(filePath).pipe(res);
});

// 5. Serve Preview WebP (Checks private event permissions)
router.get('/preview/:filename', optionalAuth, async (req: AuthRequest, res: Response) => {
  const filename = path.basename(req.params.filename);
  const filePath = path.join(PREVIEWS_DIR, filename);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Preview not found' });
  }

  const accessKey = (req.query.accessKey as string) || (req.headers['x-event-key'] as string);
  const isAllowed = await checkMediaAccess(filename, req.user, accessKey);
  if (!isAllowed) {
    return res.status(403).json({ error: 'Access denied: private event media.' });
  }

  res.setHeader('Content-Type', 'image/webp');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  fs.createReadStream(filePath).pipe(res);
});

// 5b. Serve Auto-Cropped Face Thumbnail WebP (used by Admin Face Index & Manual Lanyard Tagging)
router.get('/face-crop/:faceId', (req: Request, res: Response) => {
  const raw = String(req.params.faceId || '').replace(/\.webp$/i, '');
  if (!/^\d+$/.test(raw)) {
    return res.status(400).json({ error: 'Invalid face ID' });
  }
  const filePath = path.join(FACE_CROPS_DIR, `face_${raw}.webp`);
  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Face crop not found' });
  }
  res.setHeader('Content-Type', 'image/webp');
  res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
  fs.createReadStream(filePath).pipe(res);
});

// 6. HTTP 206 Partial Content Video Range Streaming (Checks private event permissions)
router.get('/stream/:filename', optionalAuth, async (req: AuthRequest, res: Response) => {
  const filename = path.basename(req.params.filename);
  const filePath = path.join(ORIGINALS_DIR, filename);

  if (!fs.existsSync(filePath)) {
    return res.status(404).json({ error: 'Video file not found' });
  }

  const accessKey = (req.query.accessKey as string) || (req.headers['x-event-key'] as string);
  const isAllowed = await checkMediaAccess(filename, req.user, accessKey);
  if (!isAllowed) {
    return res.status(403).json({ error: 'Access denied: private event video.' });
  }

  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  const ext = path.extname(filename).toLowerCase();
  const contentType = ext === '.webm' ? 'video/webm' : 'video/mp4';

  if (!range) {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': contentType,
      'Accept-Ranges': 'bytes',
    });
    fs.createReadStream(filePath).pipe(res);
    return;
  }

  const parts = range.replace(/bytes=/, '').split('-');
  const start = parseInt(parts[0], 10);
  const end = parts[1] ? parseInt(parts[1], 10) : fileSize - 1;

  if (start >= fileSize || end >= fileSize) {
    res.status(416).setHeader('Content-Range', `bytes */${fileSize}`);
    return res.end();
  }

  const chunkSize = end - start + 1;
  const stream = fs.createReadStream(filePath, { start, end });

  res.writeHead(206, {
    'Content-Range': `bytes ${start}-${end}/${fileSize}`,
    'Accept-Ranges': 'bytes',
    'Content-Length': chunkSize,
    'Content-Type': contentType,
  });

  stream.pipe(res);
});

// 6a. Native HTML5 Video Range Streamer with Bounded LRU Cache (max 1.5 GB) + Dual-Source Drive Fallback + Faststart .MOV Remux
// Eliminates Google Drive iframe third-party cookie failures ("Unable to load video"), Drive 403 rate limits, & broken mobile iframe UI!
const VIDEO_CACHE_DIR = path.join(CHUNKS_DIR, 'video-cache');
const VIDEO_CACHE_MAX_BYTES = 1.5 * 1024 * 1024 * 1024; // 1.5 GB hard ceiling
const VIDEO_CACHE_MAX_FILE_BYTES = 250 * 1024 * 1024; // Only cache videos <= 250 MB
const VIDEO_CACHE_MIN_FREE_DISK_BYTES = 8 * 1024 * 1024 * 1024; // Keep >= 8 GB disk free at all times
const videoCacheInFlight = new Map<number, Promise<string | null>>();

function getDiskFreeBytes(dirPath: string): number {
  try {
    const stat = (fs as any).statfsSync?.(dirPath);
    if (stat && typeof stat.bavail === 'number' && typeof stat.bsize === 'number') {
      return stat.bavail * stat.bsize;
    }
  } catch {}
  return Number.MAX_SAFE_INTEGER;
}

function pruneVideoCacheLru(excludePath?: string) {
  try {
    if (!fs.existsSync(VIDEO_CACHE_DIR)) return;
    const entries = fs
      .readdirSync(VIDEO_CACHE_DIR)
      .filter((name) => name.endsWith('.mp4') || name.endsWith('.webm'))
      .map((name) => {
        const full = path.join(VIDEO_CACHE_DIR, name);
        try {
          const st = fs.statSync(full);
          return { full, size: st.size, mtimeMs: st.mtimeMs };
        } catch {
          return null;
        }
      })
      .filter((x): x is { full: string; size: number; mtimeMs: number } => x !== null)
      .sort((a, b) => a.mtimeMs - b.mtimeMs); // Oldest first (LRU)

    let total = entries.reduce((sum, e) => sum + e.size, 0);
    for (const entry of entries) {
      const diskFree = getDiskFreeBytes(VIDEO_CACHE_DIR);
      if (total <= VIDEO_CACHE_MAX_BYTES && diskFree >= VIDEO_CACHE_MIN_FREE_DISK_BYTES) break;
      if (excludePath && entry.full === excludePath) continue;
      try {
        fs.unlinkSync(entry.full);
        total -= entry.size;
      } catch {}
    }
  } catch {}
}

function serveLocalVideoWithRange(req: Request, res: Response, filePath: string, mimeType: string) {
  const stat = fs.statSync(filePath);
  const fileSize = stat.size;
  const range = req.headers.range;

  res.setHeader('Cross-Origin-Resource-Policy', 'cross-origin');
  res.setHeader('X-Accel-Buffering', 'no');

  if (!range) {
    res.writeHead(200, {
      'Content-Length': fileSize,
      'Content-Type': mimeType,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=3600',
    });
    return fs.createReadStream(filePath).pipe(res);
  }

  const parts = range.replace(/bytes=/, '').split('-');
  const start = parseInt(parts[0], 10);
  const end = parts[1] ? Math.min(fileSize - 1, parseInt(parts[1], 10)) : fileSize - 1;
  if (isNaN(start) || start < 0 || start >= fileSize || end < start) {
    res.status(416).setHeader('Content-Range', `bytes */${fileSize}`);
    return res.end();
  }

  const chunkSize = end - start + 1;
  res.writeHead(206, {
    'Content-Range': `bytes ${start}-${end}/${fileSize}`,
    'Accept-Ranges': 'bytes',
    'Content-Length': chunkSize,
    'Content-Type': mimeType,
    'Cache-Control': 'private, max-age=3600',
  });
  return fs.createReadStream(filePath, { start, end }).pipe(res);
}

async function fetchDriveVideoUpstream(
  driveFileId: string,
  rangeHeader?: string,
  signal?: AbortSignal
): Promise<globalThis.Response> {
  const attempts: Array<{ url: string; headers: Record<string, string>; label: string }> = [];

  try {
    const creds = await getGDriveReadCredentials();
    const headers: Record<string, string> = {};
    let apiUrl = `${GDRIVE_API_BASE}/drive/v3/files/${encodeURIComponent(driveFileId)}?alt=media&acknowledgeAbuse=true`;
    if (creds.mode === 'api_key') {
      apiUrl += `&key=${encodeURIComponent(creds.apiKey)}`;
    } else {
      headers.Authorization = `Bearer ${creds.accessToken}`;
    }
    if (rangeHeader) headers.Range = rangeHeader;
    attempts.push({ url: apiUrl, headers, label: 'drive-api-v3' });
  } catch {}

  // Public direct download fallback (independent quota bucket; avoids Drive API v3 anonymous 403 rate limits)
  const directHeaders: Record<string, string> = {
    'User-Agent': 'Mozilla/5.0 (compatible; PowerPlayCAM/2.4)',
  };
  if (rangeHeader) directHeaders.Range = rangeHeader;
  attempts.push({
    url: `https://drive.usercontent.google.com/download?id=${encodeURIComponent(driveFileId)}&export=download&confirm=t`,
    headers: directHeaders,
    label: 'drive-usercontent',
  });

  let lastRes: globalThis.Response | null = null;
  for (const att of attempts) {
    const r = await fetch(att.url, {
      method: 'GET',
      headers: att.headers,
      redirect: 'follow',
      signal,
    });
    const ct = (r.headers.get('content-type') || '').toLowerCase();
    // Reject HTML "Sorry..." / virus-scan / auth pages and try next source
    if ((r.ok || r.status === 206) && !ct.includes('text/html')) {
      return r;
    }
    lastRes = r;
    try {
      await r.body?.cancel();
    } catch {}
  }

  if (lastRes) return lastRes;
  throw new Error('Tidak ada sumber Google Drive yang tersedia.');
}

function remuxMovToFaststartMp4(inputPath: string, outputPath: string): Promise<void> {
  return new Promise((resolve, reject) => {
    const ff = spawn(
      'ffmpeg',
      ['-nostdin', '-y', '-loglevel', 'error', '-i', inputPath, '-c:v', 'copy', '-c:a', 'aac', '-b:a', '128k', '-movflags', '+faststart', outputPath],
      { windowsHide: true }
    );
    let errText = '';
    ff.stderr?.on('data', (d) => {
      errText += d.toString();
    });
    ff.on('error', reject);
    ff.on('close', (code) => {
      if (code === 0 && fs.existsSync(outputPath) && fs.statSync(outputPath).size > 0) {
        resolve();
      } else {
        reject(new Error(`ffmpeg remux failed (${code}): ${errText.slice(0, 200)}`));
      }
    });
  });
}

function ensureCachedDriveVideo(item: {
  id: number;
  driveFileId: string;
  originalName: string | null;
  originalFilename: string | null;
  originalSize: number | null;
  originalMimeType: string | null;
}): Promise<string | null> {
  const isWebm =
    path.extname(item.originalName || item.originalFilename || '').toLowerCase() === '.webm' ||
    item.originalMimeType === 'video/webm';
  const cacheExt = isWebm ? '.webm' : '.mp4';
  const finalPath = path.join(VIDEO_CACHE_DIR, `video_${item.id}${cacheExt}`);

  if (fs.existsSync(finalPath) && fs.statSync(finalPath).size > 0) {
    return Promise.resolve(finalPath);
  }
  if (item.originalSize && item.originalSize > VIDEO_CACHE_MAX_FILE_BYTES) {
    return Promise.resolve(null);
  }

  const existing = videoCacheInFlight.get(item.id);
  if (existing) return existing;

  const job = (async (): Promise<string | null> => {
    fs.mkdirSync(VIDEO_CACHE_DIR, { recursive: true });
    if (getDiskFreeBytes(VIDEO_CACHE_DIR) < VIDEO_CACHE_MIN_FREE_DISK_BYTES) {
      pruneVideoCacheLru();
      if (getDiskFreeBytes(VIDEO_CACHE_DIR) < VIDEO_CACHE_MIN_FREE_DISK_BYTES) {
        return null;
      }
    }

    const srcExt = path.extname(item.originalName || item.originalFilename || '').toLowerCase();
    const needsMovRemux = srcExt === '.mov' || item.originalMimeType === 'video/quicktime';
    const rawTmp = path.join(VIDEO_CACHE_DIR, `video_${item.id}_${Date.now()}.download`);
    const remuxTmp = path.join(VIDEO_CACHE_DIR, `video_${item.id}_${Date.now()}.remux.mp4`);

    try {
      const upstream = await fetchDriveVideoUpstream(item.driveFileId);
      if (!upstream.ok || !upstream.body) {
        return null;
      }
      await pipeline(Readable.fromWeb(upstream.body as any), fs.createWriteStream(rawTmp));
      const downloadedSize = fs.statSync(rawTmp).size;
      if (downloadedSize <= 0) {
        try { fs.unlinkSync(rawTmp); } catch {}
        return null;
      }

      if (needsMovRemux) {
        await remuxMovToFaststartMp4(rawTmp, remuxTmp);
        try { fs.unlinkSync(rawTmp); } catch {}
        fs.renameSync(remuxTmp, finalPath);
      } else {
        fs.renameSync(rawTmp, finalPath);
      }

      pruneVideoCacheLru(finalPath);
      return finalPath;
    } catch (err: any) {
      console.warn(`[Video Cache] Failed to cache video ${item.id}:`, err?.message || err);
      try { if (fs.existsSync(rawTmp)) fs.unlinkSync(rawTmp); } catch {}
      try { if (fs.existsSync(remuxTmp)) fs.unlinkSync(remuxTmp); } catch {}
      return null;
    } finally {
      videoCacheInFlight.delete(item.id);
    }
  })();

  videoCacheInFlight.set(item.id, job);
  return job;
}

router.get('/video/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id) || id <= 0) {
    return res.status(400).json({ error: 'Invalid media ID.' });
  }

  try {
    const item = await prisma.media.findUnique({
      where: { id },
      include: { event: true },
    });
    if (!item || item.type !== 'VIDEO') {
      return res.status(404).json({ error: 'Video not found.' });
    }

    if (item.event) {
      const accessKey = (req.query.accessKey as string) || (req.headers['x-event-key'] as string);
      const access = await checkEventAccess(item.event as any, req.user, accessKey);
      if (!access.allowed) {
        return res.status(403).json({ error: 'Access denied: private event video.' });
      }
    }

    const ext = path.extname(item.originalName || item.originalFilename || '').toLowerCase();
    const isWebm = ext === '.webm' || item.originalMimeType === 'video/webm';
    const isMov = ext === '.mov' || item.originalMimeType === 'video/quicktime';
    const resolvedMime = isWebm ? 'video/webm' : 'video/mp4';

    // Path A: Stream from local original disk file if present
    const originalPath = resolveOriginalDiskFile(item);
    if (originalPath && fs.existsSync(originalPath)) {
      return serveLocalVideoWithRange(req, res, originalPath, resolvedMime);
    }

    // Path B: Bounded NVMe LRU Video Cache HIT (instant 5ms Range serving, zero Drive quota!)
    const cachedFilePath = path.join(VIDEO_CACHE_DIR, `video_${item.id}${isWebm ? '.webm' : '.mp4'}`);
    if (fs.existsSync(cachedFilePath) && fs.statSync(cachedFilePath).size > 0) {
      try {
        const now = new Date();
        fs.utimesSync(cachedFilePath, now, now);
      } catch {}
      return serveLocalVideoWithRange(req, res, cachedFilePath, resolvedMime);
    }

    if (!item.driveFileId) {
      return res.status(404).json({ error: 'Video stream source not available.' });
    }

    // Path C: For .MOV (often pcm_s16le audio / moov-at-end), download + faststart/AAC remux once then serve natively
    if (isMov && (!item.originalSize || item.originalSize <= VIDEO_CACHE_MAX_FILE_BYTES)) {
      const preparedPath = await ensureCachedDriveVideo({
        id: item.id,
        driveFileId: item.driveFileId,
        originalName: item.originalName,
        originalFilename: item.originalFilename,
        originalSize: item.originalSize,
        originalMimeType: item.originalMimeType,
      });
      if (preparedPath && fs.existsSync(preparedPath)) {
        return serveLocalVideoWithRange(req, res, preparedPath, 'video/mp4');
      }
    }

    // Path D: Stream immediately from Google Drive (dual-source fallback) AND warm LRU cache in background
    if (!item.originalSize || item.originalSize <= VIDEO_CACHE_MAX_FILE_BYTES) {
      void ensureCachedDriveVideo({
        id: item.id,
        driveFileId: item.driveFileId,
        originalName: item.originalName,
        originalFilename: item.originalFilename,
        originalSize: item.originalSize,
        originalMimeType: item.originalMimeType,
      });
    }

    const OPEN_RANGE_CHUNK_BYTES = 4 * 1024 * 1024;
    const incomingRange = typeof req.headers.range === 'string' ? req.headers.range.trim() : '';
    let upstreamRange: string | undefined;
    if (incomingRange) {
      const m = incomingRange.match(/^bytes=(\d+)-(\d*)$/);
      if (m) {
        const start = parseInt(m[1], 10);
        const explicitEnd = m[2] ? parseInt(m[2], 10) : null;
        if (explicitEnd !== null && !isNaN(explicitEnd) && explicitEnd >= start) {
          upstreamRange = `bytes=${start}-${explicitEnd}`;
        } else {
          const totalBytes = item.originalSize && item.originalSize > 0 ? Math.floor(item.originalSize) : null;
          const cappedEnd = totalBytes
            ? Math.min(totalBytes - 1, start + OPEN_RANGE_CHUNK_BYTES - 1)
            : start + OPEN_RANGE_CHUNK_BYTES - 1;
          upstreamRange = `bytes=${start}-${Math.max(start, cappedEnd)}`;
        }
      } else {
        upstreamRange = incomingRange;
      }
    } else if (item.originalSize && item.originalSize > OPEN_RANGE_CHUNK_BYTES) {
      upstreamRange = `bytes=0-${OPEN_RANGE_CHUNK_BYTES - 1}`;
    }

    const abortController = new AbortController();
    const onClientClose = () => {
      try {
        abortController.abort();
      } catch {}
    };
    req.on('close', onClientClose);
    res.on('close', onClientClose);

    const upstream = await fetchDriveVideoUpstream(item.driveFileId, upstreamRange, abortController.signal);
    const upstreamCt = (upstream.headers.get('content-type') || '').toLowerCase();

    if ((!upstream.ok && upstream.status !== 206) || upstreamCt.includes('text/html')) {
      console.error(`[Video Proxy] Drive upstream ${upstream.status} (${upstreamCt}) for media ${id}`);
      if (!res.headersSent) {
        return res.status(upstream.status === 416 ? 416 : 502).json({
          error: 'Gagal memuat stream video dari Google Drive.',
        });
      }
      return res.end();
    }

    const statusCode = upstream.status === 206 ? 206 : 200;
    const outHeaders: Record<string, string> = {
      'Content-Type': resolvedMime,
      'Accept-Ranges': 'bytes',
      'Cache-Control': 'private, max-age=3600',
      'X-Accel-Buffering': 'no',
      'Cross-Origin-Resource-Policy': 'cross-origin',
    };
    const contentRange = upstream.headers.get('content-range');
    const contentLength = upstream.headers.get('content-length');
    if (contentRange) outHeaders['Content-Range'] = contentRange;
    if (contentLength) outHeaders['Content-Length'] = contentLength;

    res.writeHead(statusCode, outHeaders);

    if (!upstream.body) {
      return res.end();
    }

    const nodeStream = Readable.fromWeb(upstream.body as any);
    nodeStream.on('error', (err: any) => {
      if (err?.name !== 'AbortError' && err?.code !== 'ERR_STREAM_PREMATURE_CLOSE') {
        console.warn(`[Video Proxy] Stream interrupted for media ${id}:`, err?.message || err);
      }
      if (!res.writableEnded) res.end();
    });
    nodeStream.pipe(res);
  } catch (err: any) {
    if (err?.name === 'AbortError') return;
    console.error(`[Video Proxy] Error for media ${id}:`, err?.message || err);
    if (!res.headersSent) {
      return res.status(500).json({ error: err?.message || 'Failed to stream video.' });
    }
    if (!res.writableEnded) res.end();
  }
});

// 6b. Smart Full-Size Original Access (Redirects to Google Drive if offloaded, else serves local original or preview)
router.get('/original/:id', optionalAuth, async (req: AuthRequest, res: Response) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    return res.status(400).json({ error: 'Invalid media ID.' });
  }

  try {
    const item = await prisma.media.findUnique({
      where: { id },
      include: { event: true },
    });
    if (!item) {
      return res.status(404).json({ error: 'Media not found.' });
    }

    if (item.event) {
      const accessKey = (req.query.accessKey as string) || (req.headers['x-event-key'] as string);
      const access = await checkEventAccess(item.event as any, req.user, accessKey);
      if (!access.allowed) {
        return res.status(403).json({ error: 'Access denied: private event media.' });
      }
    }

    const forceDownload = req.query.download === '1' || req.query.download === 'true';
    const preferDrive = req.query.source === 'drive';

    if (preferDrive && item.driveUrl) {
      return res.redirect(302, forceDownload && item.driveDownloadUrl ? item.driveDownloadUrl : item.driveUrl);
    }

    const originalPath = resolveOriginalDiskFile(item);
    if (originalPath && fs.existsSync(originalPath)) {
      const stat = fs.statSync(originalPath);
      const rawBase = item.originalName ? path.posix.basename(item.originalName) : path.basename(originalPath);
      const safeName = rawBase.replace(/["\r\n]/g, '') || path.basename(originalPath);
      res.setHeader('Content-Type', item.originalMimeType || 'application/octet-stream');
      res.setHeader('Content-Length', String(stat.size));
      res.setHeader(
        'Content-Disposition',
        `${forceDownload ? 'attachment' : 'inline'}; filename="${safeName}"`
      );
      return fs.createReadStream(originalPath).pipe(res);
    }

    if (item.driveUrl) {
      return res.redirect(302, forceDownload && item.driveDownloadUrl ? item.driveDownloadUrl : item.driveUrl);
    }

    if (item.previewUrl) {
      return res.redirect(302, item.previewUrl);
    }
    return res.status(404).json({ error: 'Original file not available.' });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// 6c. Internal Post-Face-Detection Hook (Called by apps/ai-worker once ai_status = 'DONE')
router.post('/internal/drive-sync/:id', async (req: Request, res: Response) => {
  const remoteIp = req.ip || req.socket.remoteAddress || '';
  const isLoopback =
    remoteIp === '127.0.0.1' ||
    remoteIp === '::1' ||
    remoteIp === '::ffff:127.0.0.1';
  const providedSecret = String(req.headers['x-internal-secret'] || '');

  if (INTERNAL_API_SECRET) {
    if (providedSecret !== INTERNAL_API_SECRET) {
      return res.status(403).json({ error: 'Forbidden internal trigger.' });
    }
  } else if (!isLoopback) {
    return res.status(403).json({ error: 'Internal hook only accepts localhost requests.' });
  }

  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    return res.status(400).json({ error: 'Invalid media ID.' });
  }

  try {
    const result = await syncMediaItemToDrive(id);
    return res.json({ success: true, mediaId: id, ...result });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// 6d. Internal Guarded On-Demand Drive Video Stager (Called by apps/ai-worker for Drive-imported videos)
router.post('/internal/drive-stage-video/:id', async (req: Request, res: Response) => {
  const remoteIp = req.ip || req.socket.remoteAddress || '';
  const isLoopback =
    remoteIp === '127.0.0.1' ||
    remoteIp === '::1' ||
    remoteIp === '::ffff:127.0.0.1';
  const providedSecret = String(req.headers['x-internal-secret'] || '');

  if (INTERNAL_API_SECRET) {
    if (providedSecret !== INTERNAL_API_SECRET) {
      return res.status(403).json({ error: 'Forbidden internal trigger.' });
    }
  } else if (!isLoopback) {
    return res.status(403).json({ error: 'Internal hook only accepts localhost requests.' });
  }

  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    return res.status(400).json({ error: 'Invalid media ID.' });
  }

  try {
    const result = await stageDriveVideoForAi(id);
    return res.json({ success: true, mediaId: id, ...result });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// 6e. Internal Cleanup of Staged Drive Video Temp File (Called immediately after AI scan finishes/aborts)
router.post('/internal/drive-cleanup-video/:id', async (req: Request, res: Response) => {
  const remoteIp = req.ip || req.socket.remoteAddress || '';
  const isLoopback =
    remoteIp === '127.0.0.1' ||
    remoteIp === '::1' ||
    remoteIp === '::ffff:127.0.0.1';
  const providedSecret = String(req.headers['x-internal-secret'] || '');

  if (INTERNAL_API_SECRET) {
    if (providedSecret !== INTERNAL_API_SECRET) {
      return res.status(403).json({ error: 'Forbidden internal trigger.' });
    }
  } else if (!isLoopback) {
    return res.status(403).json({ error: 'Internal hook only accepts localhost requests.' });
  }

  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    return res.status(400).json({ error: 'Invalid media ID.' });
  }

  try {
    const result = cleanupStagedDriveVideo(id);
    return res.json({ success: true, mediaId: id, ...result });
  } catch (err: any) {
    return res.status(500).json({ error: err.message });
  }
});

// 7. Statistics Monitor
router.get('/stats', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const callerId = req.user?.userId;
    const isAdmin = req.user?.role === 'ADMIN';

    const whereScope: any = isAdmin
      ? {}
      : callerId
      ? { OR: [{ eventId: null }, { event: { isPublic: true } }, { event: { organizerId: callerId } }] }
      : { OR: [{ eventId: null }, { event: { isPublic: true } }] };

    const [photoCount, videoCount, pendingCount, processingCount, doneCount, failedCount] = await Promise.all([
      prisma.media.count({ where: { ...whereScope, type: 'PHOTO' } }),
      prisma.media.count({ where: { ...whereScope, type: 'VIDEO' } }),
      prisma.media.count({ where: { ...whereScope, aiStatus: 'PENDING' } }),
      prisma.media.count({ where: { ...whereScope, aiStatus: 'PROCESSING' } }),
      prisma.media.count({ where: { ...whereScope, aiStatus: 'DONE' } }),
      prisma.media.count({ where: { ...whereScope, aiStatus: 'FAILED' } }),
    ]);

    res.json({
      total: photoCount + videoCount,
      photos: photoCount,
      videos: videoCount,
      searchable: doneCount,
      uploaded: photoCount + videoCount,
      queue: {
        pending: pendingCount,
        processing: processingCount,
        done: doneCount,
        failed: failedCount,
        searchable: doneCount,
        uploaded: photoCount + videoCount,
        concurrency: 1,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 8. Delete Media Item (Requires ORGANIZER or ADMIN & Event Ownership)
router.delete('/:id', authMiddleware, requireRole(['ORGANIZER', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  const id = parseInt(req.params.id, 10);
  if (isNaN(id)) {
    return res.status(400).json({ error: 'Invalid media ID.' });
  }

  try {
    const item = await prisma.media.findUnique({
      where: { id },
      include: { event: true },
    });

    if (!item) {
      return res.status(404).json({ error: 'Media not found.' });
    }

    // Ownership check: If attached to an event, caller must own that event or be an ADMIN
    if (item.event && item.event.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({
        error: 'Forbidden: You cannot delete media belonging to another organizer.',
      });
    }

    // Remove DB record
    await prisma.media.delete({ where: { id } });

    // Clean up thumbnails & previews if exists
    try {
      if (item.thumbnailUrl) {
        const tbName = path.basename(item.thumbnailUrl);
        const tbPath = path.join(THUMBNAILS_DIR, tbName);
        if (fs.existsSync(tbPath)) fs.unlinkSync(tbPath);
      }
    } catch (e: any) {
      console.warn('Could not immediately unlink thumbnail:', e.message);
    }

    try {
      if (item.previewUrl && item.previewUrl.includes('/preview/')) {
        const pvName = path.basename(item.previewUrl);
        const pvPath = path.join(PREVIEWS_DIR, pvName);
        if (fs.existsSync(pvPath)) fs.unlinkSync(pvPath);
      }
    } catch (e: any) {
      console.warn('Could not immediately unlink preview:', e.message);
    }

    try {
      const origPath = resolveOriginalDiskFile(item);
      if (origPath && fs.existsSync(origPath)) fs.unlinkSync(origPath);
    } catch (e: any) {
      console.warn('Could not immediately unlink original:', e.message);
    }

    res.json({ success: true, message: 'Media successfully deleted.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
