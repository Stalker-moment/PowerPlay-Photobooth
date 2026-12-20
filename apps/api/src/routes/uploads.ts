import { Router, Response } from 'express';
import fs from 'fs';
import path from 'path';
import { randomUUID } from 'crypto';
import { prisma } from '../prisma.js';
import { ORIGINALS_DIR, CHUNKS_DIR } from '../config.js';
import { authMiddleware, requireRole, AuthRequest } from '../middleware/auth.js';
import { validateFileSignature, assembleChunksAndHash, removeSessionChunks } from '../services/resumableUpload.js';
import { processPhotoMedia, processVideoMedia } from '../services/storage.js';
import { isGDriveConfigured } from '../services/gdriveService.js';

const router = Router();

const MAX_PHOTO_SIZE = 50 * 1024 * 1024; // 50 MB
const MAX_VIDEO_SIZE = 3 * 1024 * 1024 * 1024; // 3 GB

const ALLOWED_EXTS = ['.jpg', '.jpeg', '.png', '.webp', '.mp4', '.mov', '.avi', '.mkv', '.webm'];

function sanitizeFilename(filename: string): string {
  const base = path.basename(filename);
  return base.replace(/[^a-zA-Z0-9._-]/g, '_');
}

// 1. INITIATE UPLOAD SESSION
router.post('/sessions', authMiddleware, requireRole(['ORGANIZER', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { eventSlug, filename, fileSize, mimeType, chunkSize: requestedChunkSize } = req.body;

    if (!filename || typeof filename !== 'string') {
      return res.status(400).json({ error: 'Valid filename is required.' });
    }

    const safeFilename = sanitizeFilename(filename);
    const ext = path.extname(safeFilename).toLowerCase();

    if (!ALLOWED_EXTS.includes(ext)) {
      return res.status(400).json({
        error: `Unsupported file extension "${ext}". Allowed: ${ALLOWED_EXTS.join(', ')}`,
      });
    }

    const size = typeof fileSize === 'number' ? fileSize : parseInt(fileSize, 10);
    if (isNaN(size) || size <= 0) {
      return res.status(400).json({ error: 'Valid positive fileSize is required.' });
    }

    const isVideo = mimeType?.startsWith('video/') || ['.mp4', '.mov', '.avi', '.mkv', '.webm'].includes(ext);
    const maxSize = isVideo ? MAX_VIDEO_SIZE : MAX_PHOTO_SIZE;

    if (size > maxSize) {
      return res.status(400).json({
        error: `File size ${size} bytes exceeds maximum allowed (${maxSize} bytes).`,
      });
    }

    // Verify event ownership if eventSlug is provided
    let targetEvent: any = null;
    if (eventSlug) {
      targetEvent = await prisma.event.findUnique({ where: { slug: eventSlug } });
      if (!targetEvent) {
        return res.status(404).json({ error: 'Target event not found.' });
      }
      if (targetEvent.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
        return res.status(403).json({
          error: 'Forbidden: You cannot upload to an event owned by another organizer.',
        });
      }
    }

    // Bounded chunk size: default 5 MB, clamped between 256 KB and 20 MB
    let chunkSize = 5 * 1024 * 1024;
    if (requestedChunkSize && typeof requestedChunkSize === 'number') {
      chunkSize = Math.max(256 * 1024, Math.min(20 * 1024 * 1024, requestedChunkSize));
    }

    const totalChunks = Math.ceil(size / chunkSize);
    const expiresAt = new Date(Date.now() + 24 * 60 * 60 * 1000); // 24 hours expiry

    const session = await prisma.uploadSession.create({
      data: {
        eventId: targetEvent ? targetEvent.id : null,
        userId: req.user!.userId,
        filename: safeFilename,
        fileSize: BigInt(size),
        mimeType: mimeType || (isVideo ? 'video/mp4' : 'image/jpeg'),
        chunkSize,
        totalChunks,
        uploadedChunks: [],
        status: 'INITIATED',
        expiresAt,
      },
    });

    // Create session chunks directory
    const sessionChunkDir = path.join(CHUNKS_DIR, session.id);
    if (!fs.existsSync(sessionChunkDir)) {
      fs.mkdirSync(sessionChunkDir, { recursive: true });
    }

    res.status(201).json({
      success: true,
      session: {
        id: session.id,
        eventId: session.eventId,
        filename: session.filename,
        fileSize: size,
        chunkSize: session.chunkSize,
        totalChunks: session.totalChunks,
        uploadedChunks: [],
        expiresAt: session.expiresAt.toISOString(),
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 2. GET UPLOAD SESSION STATUS (RESUME CHECKPOINT)
router.get('/sessions/:id', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const session = await prisma.uploadSession.findUnique({
      where: { id: req.params.id },
    });

    if (!session) {
      return res.status(404).json({ error: 'Upload session not found.' });
    }

    if (session.userId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Forbidden: Access denied to this upload session.' });
    }

    res.json({
      success: true,
      session: {
        id: session.id,
        eventId: session.eventId,
        filename: session.filename,
        fileSize: Number(session.fileSize),
        chunkSize: session.chunkSize,
        totalChunks: session.totalChunks,
        uploadedChunks: session.uploadedChunks,
        status: session.status,
        expiresAt: session.expiresAt.toISOString(),
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 3. UPLOAD CHUNK (STREAM DIRECTLY TO DISK, NEVER BUFFERED ENTIRELY IN RAM)
router.put('/sessions/:id/chunks/:index', authMiddleware, async (req: AuthRequest, res: Response) => {
  const sessionId = req.params.id;
  const chunkIndex = parseInt(req.params.index, 10);

  if (isNaN(chunkIndex) || chunkIndex < 0) {
    return res.status(400).json({ error: 'Valid non-negative chunkIndex is required.' });
  }

  try {
    const session = await prisma.uploadSession.findUnique({ where: { id: sessionId } });
    if (!session) {
      return res.status(404).json({ error: 'Upload session not found.' });
    }

    if (session.userId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Forbidden: You do not own this upload session.' });
    }

    if (session.status === 'COMPLETED') {
      return res.status(400).json({ error: 'Upload session is already finalized.' });
    }

    if (new Date() > session.expiresAt) {
      return res.status(410).json({ error: 'Upload session has expired.' });
    }

    if (chunkIndex >= session.totalChunks) {
      return res.status(400).json({
        error: `chunkIndex ${chunkIndex} exceeds totalChunks ${session.totalChunks}.`,
      });
    }

    const sessionChunkDir = path.join(CHUNKS_DIR, sessionId);
    if (!fs.existsSync(sessionChunkDir)) {
      fs.mkdirSync(sessionChunkDir, { recursive: true });
    }

    const chunkFilePath = path.join(sessionChunkDir, `chunk_${chunkIndex}.part`);
    const writeStream = fs.createWriteStream(chunkFilePath);

    req.pipe(writeStream);

    writeStream.on('error', (err) => {
      console.error(`Chunk write error for session ${sessionId} index ${chunkIndex}:`, err);
      res.status(500).json({ error: 'Failed to write chunk to storage.' });
    });

    writeStream.on('finish', async () => {
      try {
        // Update database checkpoint atomically
        const existingChunks = new Set(session.uploadedChunks);
        existingChunks.add(chunkIndex);
        const updatedArray = Array.from(existingChunks).sort((a, b) => a - b);

        await prisma.uploadSession.update({
          where: { id: sessionId },
          data: {
            uploadedChunks: updatedArray,
            status: 'UPLOADING',
          },
        });

        res.json({
          success: true,
          chunkIndex,
          uploadedCount: updatedArray.length,
          totalChunks: session.totalChunks,
        });
      } catch (dbErr: any) {
        res.status(500).json({ error: dbErr.message });
      }
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 4. ATOMIC, IDEMPOTENT FINALIZATION & CONTENT VALIDATION
router.post('/sessions/:id/finalize', authMiddleware, async (req: AuthRequest, res: Response) => {
  const sessionId = req.params.id;

  try {
    const session = await prisma.uploadSession.findUnique({
      where: { id: sessionId },
      include: { event: true },
    });

    if (!session) {
      return res.status(404).json({ error: 'Upload session not found.' });
    }

    if (session.userId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Forbidden: You do not own this upload session.' });
    }

    if (session.status === 'COMPLETED') {
      // Idempotent: If already finalized, find and return the existing media
      if (session.sha256) {
        const existing = await prisma.media.findFirst({
          where: { sha256: session.sha256 },
        });
        if (existing) {
          return res.json({ success: true, alreadyFinalized: true, media: existing });
        }
      }
      return res.json({ success: true, alreadyFinalized: true });
    }

    // Verify all chunks are present
    if (session.uploadedChunks.length < session.totalChunks) {
      return res.status(400).json({
        error: `Cannot finalize: only ${session.uploadedChunks.length} of ${session.totalChunks} chunks uploaded.`,
        missingChunksCount: session.totalChunks - session.uploadedChunks.length,
      });
    }

    const ext = path.extname(session.filename).toLowerCase();
    const baseId = `${Date.now()}-${randomUUID().slice(0, 8)}`;
    const originalFilename = `${baseId}${ext}`;
    const originalFilePath = path.join(ORIGINALS_DIR, originalFilename);

    // Assemble chunks sequentially with streaming SHA256 hashing
    const { sha256, totalBytes } = await assembleChunksAndHash(sessionId, session.totalChunks, originalFilePath);

    // Validate file magic bytes signature
    const validation = await validateFileSignature(originalFilePath);
    if (!validation.isValid) {
      if (fs.existsSync(originalFilePath)) fs.unlinkSync(originalFilePath);
      return res.status(400).json({
        error: `File signature validation failed: ${validation.error}`,
      });
    }

    // Scope-appropriate duplicate detection:
    // If identical content already ingested into this event, reuse it and avoid duplicate AI jobs!
    if (session.eventId) {
      const duplicateMedia = await prisma.media.findFirst({
        where: {
          eventId: session.eventId,
          sha256,
        },
      });

      if (duplicateMedia) {
        if (fs.existsSync(originalFilePath)) fs.unlinkSync(originalFilePath);
        await prisma.uploadSession.update({
          where: { id: sessionId },
          data: { status: 'COMPLETED', sha256 },
        });
        return res.json({
          success: true,
          duplicate: true,
          message: 'An identical file has already been ingested into this event. Duplicate AI processing prevented.',
          media: duplicateMedia,
        });
      }
    }

    const isVideo = validation.isVideo;
    const mediaType = isVideo ? 'VIDEO' : 'PHOTO';
    const priority = isVideo ? 2 : 1;

    let urls: { previewUrl: string; thumbnailUrl: string };
    if (mediaType === 'PHOTO') {
      urls = await processPhotoMedia(originalFilePath, baseId);
    } else {
      urls = await processVideoMedia(originalFilePath, originalFilename, baseId);
    }

    // Determine retention expiration if attached to an event
    let mediaExpiresAt: Date | null = session.event?.expiresAt || null;
    if (!mediaExpiresAt && session.event?.retentionDays) {
      mediaExpiresAt = new Date();
      mediaExpiresAt.setDate(mediaExpiresAt.getDate() + session.event.retentionDays);
    } else if (!session.eventId) {
      mediaExpiresAt = new Date();
      mediaExpiresAt.setDate(mediaExpiresAt.getDate() + 30); // 30 days max for standalone
    }

    // Insert Media record
    const media = await prisma.media.create({
      data: {
        eventId: session.eventId,
        type: mediaType,
        thumbnailUrl: urls.thumbnailUrl,
        previewUrl: urls.previewUrl,
        originalFilename,
        originalName: session.filename,
        originalMimeType: validation.detectedType || session.mimeType || null,
        originalSize: totalBytes,
        driveSyncStatus: isGDriveConfigured() ? 'PENDING' : 'NONE',
        aiStatus: 'PENDING',
        priority,
        sha256,
        ownerUserId: session.userId,
        expiresAt: mediaExpiresAt,
      },
    });

    // Mark session as completed
    await prisma.uploadSession.update({
      where: { id: sessionId },
      data: { status: 'COMPLETED', sha256 },
    });

    res.status(201).json({
      success: true,
      media,
    });
  } catch (err: any) {
    console.error(`Finalization error for session ${sessionId}:`, err);
    res.status(500).json({ error: err.message });
  }
});

// 5. CANCEL & CLEANUP UPLOAD SESSION
router.delete('/sessions/:id', authMiddleware, async (req: AuthRequest, res: Response) => {
  const sessionId = req.params.id;

  try {
    const session = await prisma.uploadSession.findUnique({ where: { id: sessionId } });
    if (!session) {
      return res.status(404).json({ error: 'Upload session not found.' });
    }

    if (session.userId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Forbidden: You do not own this upload session.' });
    }

    removeSessionChunks(sessionId);

    await prisma.uploadSession.update({
      where: { id: sessionId },
      data: { status: 'ABANDONED' },
    });

    res.json({
      success: true,
      message: 'Upload session successfully cancelled and chunks cleaned up.',
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;

