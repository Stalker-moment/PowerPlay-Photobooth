import fs from 'fs';
import path from 'path';
import { Router, Response } from 'express';
import { prisma } from '../prisma.js';
import { EXPORTS_DIR } from '../config.js';
import { authMiddleware, optionalAuth, AuthRequest } from '../middleware/auth.js';
import { checkMediaAccess } from './media.js';
import { streamMediaZip, ExportMediaItem } from '../services/exportService.js';
import jwt from 'jsonwebtoken';
import { JWT_SECRET } from '../config.js';

const router = Router();
const MAX_EXPORT_ITEMS = 100;
const DIRECT_STREAM_LIMIT = 25;

// Helper to authenticate download requests via query param (?token=) or header
async function authenticateDownload(req: any): Promise<{ userId: string; role: string } | null> {
  const token = (req.query.token as string) || (req.headers.authorization?.replace(/^Bearer\s+/i, ''));
  if (!token) return null;
  try {
    const decoded = jwt.verify(token, JWT_SECRET) as any;
    if (!decoded || !decoded.userId) return null;
    const user = await prisma.user.findUnique({
      where: { id: decoded.userId },
      select: { id: true, role: true, tokenVersion: true },
    });
    if (!user || user.tokenVersion !== decoded.tokenVersion) return null;
    return { userId: user.id, role: user.role };
  } catch {
    return null;
  }
}

// 1. INITIATE BACKGROUND EXPORT JOB
router.post('/', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.userId;
    const { mediaIds, title } = req.body;

    if (!Array.isArray(mediaIds) || mediaIds.length === 0) {
      return res.status(400).json({ error: 'mediaIds array is required and cannot be empty.' });
    }

    if (mediaIds.length > MAX_EXPORT_ITEMS) {
      return res.status(400).json({
        error: `Export exceeds maximum allowed items (${MAX_EXPORT_ITEMS}). Please select fewer items.`,
      });
    }

    const uniqueIds = Array.from(new Set(mediaIds.map((id) => Number(id)).filter((id) => !isNaN(id) && id > 0)));
    if (uniqueIds.length === 0) {
      return res.status(400).json({ error: 'Valid positive integer mediaIds required.' });
    }

    // Fetch all requested media records
    const mediaItems = await prisma.media.findMany({
      where: { id: { in: uniqueIds } },
      select: { id: true, type: true, thumbnailUrl: true, previewUrl: true, eventId: true },
    });

    if (mediaItems.length === 0) {
      return res.status(404).json({ error: 'None of the requested media items were found.' });
    }

    // Permission check across PUBLIC, UNLISTED, and INVITED_ONLY modes
    for (const item of mediaItems) {
      const allowed = await checkMediaAccess(item.thumbnailUrl, req.user);
      if (!allowed) {
        return res.status(403).json({
          error: `Access denied. Media item #${item.id} belongs to a private event you do not have permission to access.`,
        });
      }
    }

    const expiresAt = new Date();
    expiresAt.setHours(expiresAt.getHours() + 24); // 24-hour expiry

    const exportJob = await prisma.exportJob.create({
      data: {
        userId,
        status: 'PROCESSING',
        totalItems: mediaItems.length,
        processedItems: 0,
        progress: 0,
        expiresAt,
      },
    });

    const targetZipPath = path.join(EXPORTS_DIR, `${exportJob.id}.zip`);
    const writeStream = fs.createWriteStream(targetZipPath);

    // Asynchronously stream without blocking response
    res.status(201).json({
      success: true,
      message: 'Export job initiated.',
      job: {
        id: exportJob.id,
        status: exportJob.status,
        totalItems: exportJob.totalItems,
        progress: exportJob.progress,
        expiresAt: exportJob.expiresAt,
      },
    });

    // Run background stream
    streamMediaZip(mediaItems as ExportMediaItem[], writeStream, {
      archiveTitle: title || 'CAM. Moments Selection',
      onProgress: async (processed, total) => {
        const pct = Math.round((processed / total) * 100);
        await prisma.exportJob.update({
          where: { id: exportJob.id },
          data: {
            processedItems: processed,
            progress: pct,
          },
        }).catch(() => {});
      },
      checkCancelled: async () => {
        const current = await prisma.exportJob.findUnique({
          where: { id: exportJob.id },
          select: { status: true },
        });
        return current?.status === 'CANCELLED';
      },
    })
      .then(async (result) => {
        const stat = fs.existsSync(targetZipPath) ? fs.statSync(targetZipPath) : null;
        await prisma.exportJob.update({
          where: { id: exportJob.id },
          data: {
            status: 'READY',
            filePath: targetZipPath,
            fileSize: stat ? BigInt(stat.size) : BigInt(result.bytesWritten),
            processedItems: result.processedItems,
            progress: 100,
          },
        });
      })
      .catch(async (err) => {
        console.warn(`[ExportJob ${exportJob.id}] Export stream error:`, err.message);
        if (fs.existsSync(targetZipPath)) {
          try { fs.unlinkSync(targetZipPath); } catch {}
        }
        await prisma.exportJob.update({
          where: { id: exportJob.id },
          data: {
            status: 'FAILED',
            error: err.message || 'Export generation failed',
          },
        }).catch(() => {});
      });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 2. GET EXPORT JOB STATUS
router.get('/:id', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const job = await prisma.exportJob.findUnique({ where: { id } });

    if (!job) {
      return res.status(404).json({ error: 'Export job not found.' });
    }

    if (job.userId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Forbidden: You do not own this export job.' });
    }

    const isExpired = job.expiresAt < new Date();
    res.json({
      success: true,
      job: {
        id: job.id,
        status: isExpired ? 'EXPIRED' : job.status,
        totalItems: job.totalItems,
        processedItems: job.processedItems,
        progress: job.progress,
        fileSize: job.fileSize ? Number(job.fileSize) : null,
        error: job.error,
        expiresAt: job.expiresAt,
        downloadUrl: job.status === 'READY' && !isExpired ? `/api/exports/${job.id}/download` : null,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 3. DOWNLOAD EXPORTED ZIP ARTIFACT
router.get('/:id/download', async (req: any, res: Response) => {
  try {
    const { id } = req.params;
    const authUser = await authenticateDownload(req);

    if (!authUser) {
      return res.status(401).json({ error: 'Authentication required to download export artifact.' });
    }

    const job = await prisma.exportJob.findUnique({ where: { id } });
    if (!job) {
      return res.status(404).json({ error: 'Export job not found.' });
    }

    if (job.userId !== authUser.userId && authUser.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Forbidden: You do not own this export artifact.' });
    }

    if (job.expiresAt < new Date()) {
      return res.status(410).json({ error: 'This export artifact has expired and is no longer available.' });
    }

    if (job.status !== 'READY' || !job.filePath || !fs.existsSync(job.filePath)) {
      return res.status(404).json({ error: 'Export artifact is not ready or has been removed.' });
    }

    const stat = fs.statSync(job.filePath);
    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="cam-moments-${job.id.substring(0, 8)}.zip"`);
    res.setHeader('Content-Length', stat.size);
    res.setHeader('Cache-Control', 'no-store');

    fs.createReadStream(job.filePath).pipe(res);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 4. CANCEL EXPORT JOB
router.post('/:id/cancel', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const { id } = req.params;
    const job = await prisma.exportJob.findUnique({ where: { id } });

    if (!job) {
      return res.status(404).json({ error: 'Export job not found.' });
    }

    if (job.userId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Forbidden: You do not own this export job.' });
    }

    if (job.filePath && fs.existsSync(job.filePath)) {
      try { fs.unlinkSync(job.filePath); } catch {}
    }

    const updated = await prisma.exportJob.update({
      where: { id },
      data: { status: 'CANCELLED' },
    });

    res.json({
      success: true,
      message: 'Export job cancelled.',
      job: {
        id: updated.id,
        status: updated.status,
        totalItems: updated.totalItems,
        processedItems: updated.processedItems,
        progress: updated.progress,
        fileSize: updated.fileSize ? Number(updated.fileSize) : null,
        error: updated.error,
        expiresAt: updated.expiresAt,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 5. DIRECT STREAMING EXPORT (Bounded to 25 items, no disk buffering)
router.get('/stream/direct', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const mediaIdsParam = (req.query.mediaIds as string) || '';
    const ids = mediaIdsParam
      .split(',')
      .map((s) => Number(s.trim()))
      .filter((n) => !isNaN(n) && n > 0);

    if (ids.length === 0) {
      return res.status(400).json({ error: 'Valid mediaIds parameter required (e.g. ?mediaIds=1,2,3).' });
    }

    if (ids.length > DIRECT_STREAM_LIMIT) {
      return res.status(400).json({
        error: `Direct stream exceeds ${DIRECT_STREAM_LIMIT} items. Please use background export endpoint (POST /api/exports).`,
      });
    }

    const mediaItems = await prisma.media.findMany({
      where: { id: { in: ids } },
      select: { id: true, type: true, thumbnailUrl: true, previewUrl: true, eventId: true },
    });

    if (mediaItems.length === 0) {
      return res.status(404).json({ error: 'No media items found.' });
    }

    // Recheck permissions on every item
    for (const item of mediaItems) {
      const allowed = await checkMediaAccess(item.thumbnailUrl, req.user);
      if (!allowed) {
        return res.status(403).json({
          error: `Access denied. Media item #${item.id} belongs to a private event you do not have permission to access.`,
        });
      }
    }

    res.setHeader('Content-Type', 'application/zip');
    res.setHeader('Content-Disposition', `attachment; filename="cam-selection-${Date.now()}.zip"`);
    res.setHeader('Transfer-Encoding', 'chunked');

    await streamMediaZip(mediaItems as ExportMediaItem[], res, {
      archiveTitle: 'CAM. Direct Stream Selection',
    });
  } catch (err: any) {
    if (!res.headersSent) {
      res.status(500).json({ error: err.message });
    }
  }
});

export default router;
