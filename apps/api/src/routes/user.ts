import { Router, Response } from 'express';
import fs from 'fs';
import path from 'path';
import busboy from 'busboy';
import { prisma } from '../prisma.js';
import { AI_WORKER_URL, THUMBNAILS_DIR } from '../config.js';
import { authMiddleware, AuthRequest } from '../middleware/auth.js';

const router = Router();

// Endpoint: Submit selfie to bind 512-d vector to user
router.post('/:id/selfie', authMiddleware, async (req: AuthRequest, res: Response) => {
  const userId = req.params.id;

  if (req.user?.userId !== userId && req.user?.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Forbidden: You can only update your own biometrics.' });
  }

  try {
    const user = await prisma.user.findUnique({ where: { id: userId } });
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    if (!user.name?.trim() || !user.phoneNumber?.trim() || !user.email?.trim()) {
      return res.status(403).json({ code: 'PROFILE_REQUIRED', error: 'Lengkapi nama, nomor kontak, dan email sebelum pencarian wajah.' });
    }

    // Enforce active FACE_ENROLLMENT consent before processing biometrics
    const latestConsent = await prisma.consentRecord.findFirst({
      where: {
        userId,
        purpose: 'FACE_ENROLLMENT',
      },
      orderBy: { grantedAt: 'desc' },
    });

    if (!latestConsent || !latestConsent.granted || latestConsent.revokedAt) {
      return res.status(403).json({
        error: 'Forbidden: Explicit consent for FACE_ENROLLMENT is required before uploading or enrolling a face.',
      });
    }

    if (!req.headers['content-type']?.includes('multipart/form-data')) {
      return res.status(400).json({ error: 'Multipart form-data required.' });
    }

    const bb = busboy({ headers: req.headers, limits: { files: 1, fileSize: 15 * 1024 * 1024 } });
    const chunks: Buffer[] = [];
    let filename = 'selfie.jpg';
    let mimeType = 'image/jpeg';
    let fileReceived = false;

    bb.on('file', (_name, file, info) => {
      fileReceived = true;
      filename = info.filename || 'selfie.jpg';
      mimeType = info.mimeType || 'image/jpeg';

      file.on('data', (data) => {
        chunks.push(data);
      });
    });

    bb.on('finish', async () => {
      if (!fileReceived || chunks.length === 0) {
        return res.status(400).json({ error: 'No image file uploaded.' });
      }

      const imageBuffer = Buffer.concat(chunks);

      try {
        // Save the avatar image locally for display on gallery profile
        const avatarFilename = `avatar-${userId}.jpg`;
        const avatarPath = path.join(THUMBNAILS_DIR, avatarFilename);
        fs.writeFileSync(avatarPath, imageBuffer);
        const avatarUrl = `/api/user/${userId}/avatar?t=${Date.now()}`;

        // Send to Python AI Worker: POST /extract-selfie
        const formData = new FormData();
        const blob = new Blob([imageBuffer], { type: mimeType });
        formData.append('file', blob, filename);

        let embeddingString: string;
        let detScore = 0.95;

        try {
          const aiRes = await fetch(`${AI_WORKER_URL}/extract-selfie`, {
            method: 'POST',
            body: formData,
            signal: AbortSignal.timeout(8000), // 8 seconds timeout
          });

          if (!aiRes.ok) {
            const errData = (await aiRes.json().catch(() => ({ detail: 'AI face extraction failed' }))) as any;
            return res.status(aiRes.status).json({
              error: errData.detail || 'Face extraction failed',
            });
          }

          const aiData = (await aiRes.json()) as { embedding: number[]; det_score: number };
          embeddingString = `[${aiData.embedding.join(',')}]`;
          detScore = aiData.det_score;
        } catch (workerErr: any) {
          console.warn('AI worker communication notice:', workerErr.message);
          return res.status(503).json({ error: 'Layanan pencarian wajah belum tersedia. Silakan coba kembali nanti.' });
        }

        // Update database with raw SQL for pgvector unsupported type
        await prisma.$executeRawUnsafe(
          `UPDATE users SET has_scanned_face = true, face_embedding = $1::vector, avatar_url = $2 WHERE id = $3`,
          embeddingString,
          avatarUrl,
          userId
        );

        const updatedUser = await prisma.user.findUnique({
          where: { id: userId },
          select: { id: true, name: true, email: true, role: true, avatarUrl: true, hasScannedFace: true, createdAt: true },
        });

        return res.json({
          success: true,
          message: 'Face successfully verified and linked to your account!',
          detScore,
          user: updatedUser,
        });
      } catch (err: any) {
        console.error('Error during selfie processing:', err);
        return res.status(500).json({
          error: `Error processing selfie: ${err.message || 'Server error'}`,
        });
      }
    });

    bb.on('error', (err) => {
      console.error('Busboy error on selfie upload:', err);
      res.status(500).json({ error: 'Failed to process file stream' });
    });

    req.pipe(bb);
  } catch (err: any) {
    console.error('Selfie upload error:', err);
    res.status(500).json({ error: err.message || 'Server error' });
  }
});

// Serve attendee selfie avatar
router.get('/:id/avatar', (req, res) => {
  const avatarPath = path.join(THUMBNAILS_DIR, `avatar-${req.params.id}.jpg`);
  if (!fs.existsSync(avatarPath)) {
    return res.status(404).send('Avatar not found');
  }
  res.setHeader('Content-Type', 'image/jpeg');
  res.setHeader('Cache-Control', 'public, max-age=3600');
  fs.createReadStream(avatarPath).pipe(res);
});

// Reset attendee face key (allows user to re-scan from clean state)
router.post('/:id/reset-face', authMiddleware, async (req: AuthRequest, res: Response) => {
  const userId = req.params.id;

  if (req.user?.userId !== userId && req.user?.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Forbidden: You can only reset your own biometrics.' });
  }

  try {
    await prisma.$executeRawUnsafe(
      `UPDATE users SET has_scanned_face = false, face_embedding = NULL WHERE id = $1`,
      userId
    );
    const updated = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, role: true, avatarUrl: true, hasScannedFace: true, createdAt: true },
    });
    res.json({ success: true, user: updated });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// Quick set attendee face from an existing media face (for interactive testing / dev personas)
router.post('/:id/bind-face-persona', authMiddleware, async (req: AuthRequest, res: Response) => {
  const userId = req.params.id;

  if (process.env.ALLOW_DEMO_AUTH !== 'true' && req.user?.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Persona face binding is disabled in production.' });
  }

  if (req.user?.userId !== userId && req.user?.role !== 'ADMIN') {
    return res.status(403).json({ error: 'Forbidden: You can only update your own biometrics.' });
  }

  const { faceId, mediaId } = req.body;
  try {
    let targetEmbedding: string | null = null;
    let avatarUrl: string | null = null;

    if (faceId) {
      const raw = await prisma.$queryRawUnsafe<any[]>(
        `SELECT embedding::text as emb, media_id FROM media_faces WHERE id = $1`,
        Number(faceId)
      );
      if (raw.length > 0) {
        targetEmbedding = raw[0].emb;
        const media = await prisma.media.findUnique({ where: { id: raw[0].media_id } });
        avatarUrl = media?.thumbnailUrl || null;
      }
    } else if (mediaId) {
      const raw = await prisma.$queryRawUnsafe<any[]>(
        `SELECT embedding::text as emb FROM media_faces WHERE media_id = $1 LIMIT 1`,
        Number(mediaId)
      );
      if (raw.length > 0) {
        targetEmbedding = raw[0].emb;
        const media = await prisma.media.findUnique({ where: { id: Number(mediaId) } });
        avatarUrl = media?.thumbnailUrl || null;
      }
    }

    if (!targetEmbedding) {
      return res.status(404).json({ error: 'Target persona face embedding not found' });
    }

    await prisma.$executeRawUnsafe(
      `UPDATE users SET has_scanned_face = true, face_embedding = $1::vector, avatar_url = COALESCE($2, avatar_url) WHERE id = $3`,
      targetEmbedding,
      avatarUrl,
      userId
    );

    const updated = await prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, name: true, email: true, role: true, avatarUrl: true, hasScannedFace: true, createdAt: true },
    });

    res.json({ success: true, user: updated });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
