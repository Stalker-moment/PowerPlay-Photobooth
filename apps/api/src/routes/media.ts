import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import busboy from 'busboy';
import { randomUUID } from 'crypto';
import { prisma } from '../prisma.js';
import { ORIGINALS_DIR, PREVIEWS_DIR, THUMBNAILS_DIR } from '../config.js';
import { processPhotoMedia, processVideoMedia } from '../services/storage.js';
import { authMiddleware, optionalAuth, requireRole, AuthRequest } from '../middleware/auth.js';
import { checkEventAccess } from './events.js';

const router = Router();

// Calibrate ArcFace cosine distance into intuitive visual similarity score percentage (0-100%).
// Note: This is an empirical similarity score to assist photo discovery, not a verified probability of legal identity.
export function computeSimilarityScore(distance: number): number {
  const d = Math.max(0, distance);
  if (d <= 0.20) {
    return Math.round(99 - (d / 0.20) * 4);
  } else if (d <= 0.35) {
    const t = (d - 0.20) / 0.15;
    return Math.round(95 - t * 7);
  } else if (d <= 0.50) {
    const t = (d - 0.35) / 0.15;
    return Math.round(88 - t * 12);
  } else if (d <= 0.65) {
    const t = (d - 0.50) / 0.15;
    return Math.round(76 - t * 16);
  } else {
    const t = Math.min(1, (d - 0.65) / 0.15);
    return Math.round(60 - t * 20);
  }
}
export const computeArcFaceConfidence = computeSimilarityScore;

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
          const record = await prisma.media.create({
            data: {
              type: mediaType,
              thumbnailUrl: urls.thumbnailUrl,
              previewUrl: urls.previewUrl,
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
    const allowed = await checkMediaAccess(media.thumbnailUrl, req.user);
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
    const user = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, role: true, avatarUrl: true, hasScannedFace: true, phoneNumber: true },
    });

    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (!user.name?.trim() || !user.phoneNumber?.trim() || !user.email?.trim()) {
      return res.status(403).json({ code: 'PROFILE_REQUIRED', error: 'Lengkapi data diri sebelum mencari foto.' });
    }

    if (!user.hasScannedFace) {
      return res.status(403).json({
        locked: true,
        message: 'Face scan required to unlock personal gallery.',
      });
    }

    // Verify durable consent for biometric matching
    const consent = await prisma.consentRecord.findFirst({
      where: { userId, purpose: 'FACE_ENROLLMENT' },
      orderBy: { grantedAt: 'desc' },
    });
    if (consent && (!consent.granted || consent.revokedAt)) {
      return res.status(403).json({
        locked: true,
        consentRevoked: true,
        message: 'Face matching consent has been withdrawn. Please grant consent in Privacy Centre to search your photos.',
      });
    }

    // Core SQL Query: Only include media that is public, standalone, or owned by the caller
    const results = await prisma.$queryRawUnsafe<any[]>(
      `
      SELECT 
          m.id,
          m.type,
          m.thumbnail_url AS "thumbnailUrl",
          m.preview_url AS "previewUrl",
          MIN(mf.embedding <=> u.face_embedding) AS "bestMatchDistance",
          ARRAY_AGG(DISTINCT mf.video_timestamp) FILTER (WHERE mf.video_timestamp IS NOT NULL) AS "videoTimestamps"
      FROM media_faces mf
      JOIN media m ON m.id = mf.media_id
      LEFT JOIN events e ON e.id = m.event_id
      JOIN users u ON u.id = $1
      WHERE m.ai_status = 'DONE'
        AND (
          e.id IS NULL
          OR (e.is_public = true AND (e.access_mode = 'PUBLIC' OR e.access_mode IS NULL))
          OR e.organizer_id = $1
          OR EXISTS (SELECT 1 FROM event_members em WHERE em.event_id = e.id AND em.user_id = $1)
        )
        AND (mf.embedding <=> u.face_embedding) <= $2
      GROUP BY m.id
      ORDER BY "bestMatchDistance" ASC, m.created_at DESC;
      `,
      userId,
      sensitivity
    );

    // Fetch user's feedback on these media items
    const mediaIds = results.map((r) => r.id);
    const feedbacks = await prisma.matchFeedback.findMany({
      where: { userId, mediaId: { in: mediaIds } },
      select: { mediaId: true, feedback: true },
    });
    const feedbackMap = new Map<number, string>(feedbacks.map((f) => [f.mediaId, f.feedback]));

    const items = results.map((r) => {
      const dist = r.bestMatchDistance !== null && r.bestMatchDistance !== undefined ? Number(r.bestMatchDistance) : null;
      const score = dist !== null ? computeSimilarityScore(dist) : null;
      return {
        ...r,
        bestMatchDistance: dist,
        similarityScore: score,
        confidenceScore: score, // Backward-compatible alias
        userFeedback: feedbackMap.get(r.id) || null,
      };
    });

    res.json({
      success: true,
      sensitivity,
      count: items.length,
      user,
      stats: {
        totalMatches: items.length,
        photosCount: items.filter((i) => i.type === 'PHOTO').length,
        videosCount: items.filter((i) => i.type === 'VIDEO').length,
        topSimilarity: items.length > 0 ? items[0].similarityScore : 0,
        avgSimilarity:
          items.length > 0
            ? Math.round(items.reduce((acc, i) => acc + (i.similarityScore || 0), 0) / items.length)
            : 0,
        confirmedCount: items.filter((i) => i.userFeedback === 'CONFIRMED').length,
        rejectedCount: items.filter((i) => i.userFeedback === 'REJECTED').length,
        topConfidence: items.length > 0 ? items[0].similarityScore : 0,
        avgConfidence:
          items.length > 0
            ? Math.round(items.reduce((acc, i) => acc + (i.similarityScore || 0), 0) / items.length)
            : 0,
      },
      items,
    });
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

    res.json({ success: true, message: 'Media successfully deleted.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
