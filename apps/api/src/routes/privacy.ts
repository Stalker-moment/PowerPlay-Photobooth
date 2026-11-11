import { Router, Response } from 'express';
import { prisma } from '../prisma.js';
import { authMiddleware, optionalAuth, requireRole, AuthRequest } from '../middleware/auth.js';
import { cleanupExpiredMedia, eraseUserData } from '../services/retention.js';

const router = Router();

const VALID_PURPOSES = ['CAMERA_ACCESS', 'PHOTO_CAPTURE', 'CLOUD_STORAGE', 'FACE_ENROLLMENT'];

// 1. GET CONSENT STATUS
router.get('/consent', authMiddleware, async (req: AuthRequest, res: Response) => {
  const userId = req.user!.userId;

  try {
    const consents = await prisma.consentRecord.findMany({
      where: { userId },
      orderBy: { grantedAt: 'desc' },
    });

    // Compute active consent per purpose (most recent record per purpose is authoritative)
    const activeMap: Record<string, boolean> = {
      CAMERA_ACCESS: false,
      PHOTO_CAPTURE: false,
      CLOUD_STORAGE: false,
      FACE_ENROLLMENT: false,
    };

    const seenPurposes = new Set<string>();
    for (const c of consents) {
      if (!seenPurposes.has(c.purpose)) {
        seenPurposes.add(c.purpose);
        activeMap[c.purpose] = Boolean(c.granted && !c.revokedAt);
      }
    }

    res.json({
      success: true,
      activeConsent: activeMap,
      history: consents,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 2. GRANT OR REVOKE CONSENT
router.post('/consent', authMiddleware, async (req: AuthRequest, res: Response) => {
  const userId = req.user!.userId;
  const { purpose, granted, version = '2026.1' } = req.body;

  if (!purpose || !VALID_PURPOSES.includes(purpose)) {
    return res.status(400).json({
      error: `Invalid consent purpose. Must be one of: ${VALID_PURPOSES.join(', ')}`,
    });
  }

  const isGranted = Boolean(granted);
  const ipAddress = req.ip || req.socket.remoteAddress || null;
  const userAgent = req.headers['user-agent'] || null;

  try {
    const consent = await prisma.consentRecord.create({
      data: {
        userId,
        purpose,
        version,
        granted: isGranted,
        ipAddress: typeof ipAddress === 'string' ? ipAddress : null,
        userAgent,
        grantedAt: new Date(),
        revokedAt: isGranted ? null : new Date(),
      },
    });

    // If withdrawing face enrollment, immediately wipe the biometric vector
    if (purpose === 'FACE_ENROLLMENT' && !isGranted) {
      await prisma.$executeRawUnsafe(
        `UPDATE users SET has_scanned_face = false, face_embedding = NULL WHERE id = $1`,
        userId
      );

      await prisma.retentionAuditLog.create({
        data: {
          action: 'CONSENT_REVOCATION',
          deletedCount: 1,
          details: JSON.stringify({
            userId,
            revokedPurpose: purpose,
            clearedBiometrics: true,
          }),
          executedBy: `USER:${userId}`,
        },
      });
    }

    res.json({
      success: true,
      consent,
      message: isGranted
        ? `Consent for ${purpose} successfully recorded.`
        : `Consent for ${purpose} successfully revoked. Biometric matching is disabled.`,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 3. EXPORT PERSONAL DATA (DATA PORTABILITY)
router.get('/my-data', authMiddleware, async (req: AuthRequest, res: Response) => {
  const userId = req.user!.userId;

  try {
    const [user, consents, ownedBoothMedia] = await Promise.all([
      prisma.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          name: true,
          email: true,
          role: true,
          avatarUrl: true,
          hasScannedFace: true,
          createdAt: true,
          updatedAt: true,
        },
      }),
      prisma.consentRecord.findMany({
        where: { userId },
        orderBy: { grantedAt: 'desc' },
      }),
      prisma.media.findMany({
        where: {
          ownerUserId: userId,
          OR: [{ isBoothMedia: true }, { eventId: null }],
        },
        select: {
          id: true,
          type: true,
          thumbnailUrl: true,
          previewUrl: true,
          isBoothMedia: true,
          expiresAt: true,
          createdAt: true,
        },
      }),
    ]);

    if (!user) {
      return res.status(404).json({ error: 'User not found.' });
    }

    // List face match references if face vector is active
    let matchedPhotos: any[] = [];
    if (user.hasScannedFace) {
      const rawMatches = await prisma.$queryRawUnsafe<any[]>(
        `
        SELECT 
            m.id,
            m.thumbnail_url AS "thumbnailUrl",
            m.preview_url AS "previewUrl",
            e.title AS "eventTitle",
            e.slug AS "eventSlug"
        FROM media_faces mf
        JOIN media m ON m.id = mf.media_id
        LEFT JOIN events e ON e.id = m.event_id
        JOIN users u ON u.id = $1
        WHERE m.ai_status = 'DONE'
          AND (e.id IS NULL OR e.is_public = true OR e.organizer_id = $1)
          AND (mf.embedding <=> u.face_embedding) <= 0.50
        GROUP BY m.id, e.title, e.slug
        ORDER BY m.created_at DESC
        LIMIT 100;
        `,
        userId
      );
      matchedPhotos = rawMatches.map((m) => ({
        ...m,
        ownershipNote: 'Shared event media remains the property of the respective event organizer; matching does not confer individual media ownership.',
      }));
    }

    res.json({
      success: true,
      exportDate: new Date().toISOString(),
      user,
      consents,
      ownedBoothMedia,
      matchedMediaReferences: matchedPhotos,
      disclaimer: {
        retentionPolicy: 'Standalone photo booth strips expire within a maximum of 30 days unless deleted earlier by owner.',
        deviceCopies: 'Photos downloaded to local files or personal storage are outside CAM. server retention and cannot be remotely deleted.',
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 4. SELF-SERVICE DATA ERASURE (RIGHT TO BE FORGOTTEN)
router.post('/delete-my-data', authMiddleware, async (req: AuthRequest, res: Response) => {
  const userId = req.user!.userId;

  try {
    const result = await eraseUserData(userId, `USER:${userId}`);
    res.json(result);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 5. SCHEDULED IDEMPOTENT RETENTION CLEANUP (ADMIN OR CRON SECRET)
router.post(['/cleanup', '/retention/cleanup'], optionalAuth, async (req: AuthRequest, res: Response) => {
  const cronSecret = req.headers['x-cron-secret'];
  const expectedSecret = process.env.CRON_SECRET || 'cam-retention-cron-2026';
  const isAdmin = req.user?.role === 'ADMIN';

  if (!isAdmin && cronSecret !== expectedSecret) {
    return res.status(403).json({ error: 'Forbidden: Admin access or valid cron secret required.' });
  }

  try {
    const testClock = req.body?.testClock || req.query.testClock;
    const controlledClockNow = testClock ? new Date(testClock as string) : undefined;
    const executedBy = isAdmin ? `ADMIN:${req.user!.userId}` : 'CRON_SECRET';

    const result = await cleanupExpiredMedia({ controlledClockNow, executedBy });
    res.json({
      success: true,
      ...result,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 6. RETENTION STATUS & METRICS
router.get('/retention-status', optionalAuth, async (_req: AuthRequest, res: Response) => {
  try {
    const now = new Date();
    const [totalMedia, expiredMedia, activeConsents, recentLogs] = await Promise.all([
      prisma.media.count(),
      prisma.media.count({ where: { expiresAt: { lte: now } } }),
      prisma.consentRecord.count({ where: { granted: true, revokedAt: null } }),
      prisma.retentionAuditLog.findMany({
        take: 10,
        orderBy: { createdAt: 'desc' },
      }),
    ]);

    res.json({
      success: true,
      policies: {
        standaloneBoothMaxRetentionDays: 30,
        eventDefaultRetentionDays: 30,
      },
      stats: {
        totalMedia,
        pendingExpiredMedia: expiredMedia,
        activeConsents,
      },
      recentLogs,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
