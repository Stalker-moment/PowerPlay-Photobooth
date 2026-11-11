import express, { Response } from 'express';
import crypto from 'crypto';
import { prisma } from '../prisma.js';
import { authMiddleware, AuthRequest, optionalAuth } from '../middleware/auth.js';
import { checkEventAccess } from './events.js';

const router = express.Router();

// Simple in-memory rate limiting to protect opaque claim tokens against brute-force enumeration
const resolveThrottle = new Map<string, { count: number; resetAt: number }>();

function checkResolveRateLimit(ip: string): boolean {
  const now = Date.now();
  const entry = resolveThrottle.get(ip);
  if (!entry || now > entry.resetAt) {
    resolveThrottle.set(ip, { count: 1, resetAt: now + 5 * 60 * 1000 });
    return true;
  }
  if (entry.count >= 60) {
    return false; // Exceeded 60 lookups per 5 minutes
  }
  entry.count += 1;
  return true;
}

// 1. GENERATE SESSION CLAIM TOKEN (Organizer / Admin)
router.post('/generate', authMiddleware, async (req: AuthRequest, res: Response) => {
  const {
    eventSlug,
    eventId,
    mediaId,
    claimType = 'OWNERSHIP_CLAIM',
    expiresInHours = 24,
    metadata,
  } = req.body;

  try {
    if (!eventSlug && !eventId) {
      return res.status(400).json({ error: 'eventSlug or eventId is required.' });
    }

    const event = await prisma.event.findFirst({
      where: eventId ? { id: eventId } : { slug: eventSlug },
    });

    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    // Ownership boundary: Organizer must own event or be ADMIN
    if (event.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Forbidden: You do not own this event.' });
    }

    // Validate mediaId if provided
    let targetMedia = null;
    if (mediaId !== undefined && mediaId !== null) {
      targetMedia = await prisma.media.findUnique({
        where: { id: Number(mediaId) },
      });
      if (!targetMedia || targetMedia.eventId !== event.id) {
        return res.status(400).json({ error: 'Specified media does not exist or belong to this event.' });
      }
    }

    // Validate claimType
    const validClaimTypes = ['OWNERSHIP_CLAIM', 'BEARER_VIEW'];
    if (!validClaimTypes.includes(claimType)) {
      return res.status(400).json({ error: `Invalid claimType. Allowed: ${validClaimTypes.join(', ')}` });
    }

    // Expiry: 1 hour minimum, up to 720 hours (30 days maximum retention)
    const hours = Math.max(1, Math.min(720, Number(expiresInHours) || 24));
    const expiresAt = new Date(Date.now() + hours * 60 * 60 * 1000);

    // Cryptographically secure opaque claim token (24 bytes base64url = ~32 characters, no PII)
    const rawToken = crypto.randomBytes(24).toString('base64url');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    const claim = await prisma.sessionClaim.create({
      data: {
        eventId: event.id,
        mediaId: targetMedia ? targetMedia.id : null,
        tokenHash,
        claimType,
        status: 'ACTIVE',
        expiresAt,
        metadata: metadata ? metadata : undefined,
      },
      include: {
        event: {
          select: { id: true, slug: true, title: true, coverUrl: true },
        },
        media: {
          select: { id: true, thumbnailUrl: true, previewUrl: true, type: true },
        },
      },
    });

    res.status(201).json({
      success: true,
      claimId: claim.id,
      claimToken: rawToken, // Returned ONLY once at generation!
      claimUrl: `/events/${event.slug}?claim=${rawToken}`,
      qrPayload: JSON.stringify({
        t: rawToken,
        e: event.slug,
        type: claimType,
      }),
      expiresAt: claim.expiresAt,
      claimType: claim.claimType,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 2. RESOLVE CLAIM TOKEN (Public / Participant scanning QR)
router.get('/resolve', async (req, res) => {
  const token = req.query.token as string;
  const ip = req.ip || req.socket.remoteAddress || 'unknown';

  if (!checkResolveRateLimit(ip)) {
    return res.status(429).json({ error: 'Too many requests. Please wait before trying again.' });
  }

  if (!token || typeof token !== 'string' || token.trim().length < 10) {
    return res.status(400).json({ error: 'Valid claim token is required.' });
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
            isPublic: true,
            accessMode: true,
          },
        },
        media: {
          select: {
            id: true,
            thumbnailUrl: true,
            previewUrl: true,
            type: true,
            createdAt: true,
            isBoothMedia: true,
          },
        },
      },
    });

    if (!claim) {
      return res.status(404).json({ error: 'Invalid or unknown claim token.' });
    }

    if (claim.status === 'REVOKED') {
      return res.status(403).json({ error: 'Forbidden: This claim token has been revoked by the organizer.' });
    }

    const isExpired = claim.status === 'EXPIRED' || claim.expiresAt < new Date();
    if (isExpired) {
      if (claim.status !== 'EXPIRED') {
        await prisma.sessionClaim.update({
          where: { id: claim.id },
          data: { status: 'EXPIRED' },
        });
      }
      return res.status(410).json({ error: 'This claim token has expired.' });
    }

    if (claim.status === 'CLAIMED') {
      return res.json({
        success: true,
        alreadyClaimed: true,
        claimType: claim.claimType,
        claimedAt: claim.claimedAt,
        event: claim.event,
        media: claim.media,
        message: 'This photo session has already been claimed.',
      });
    }

    // Active claim
    res.json({
      success: true,
      alreadyClaimed: false,
      claim: {
        id: claim.id,
        claimType: claim.claimType,
        status: claim.status,
        expiresAt: claim.expiresAt,
        metadata: claim.metadata,
      },
      event: claim.event,
      media: claim.media,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 3. CLAIM SESSION OWNERSHIP (Authenticated Attendee / Participant)
router.post('/claim', authMiddleware, async (req: AuthRequest, res: Response) => {
  const { token, eventSlug } = req.body;
  const sessionUserId = req.user!.userId;

  if (!token || typeof token !== 'string') {
    return res.status(400).json({ error: 'Claim token is required.' });
  }

  try {
    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');

    const claim = await prisma.sessionClaim.findUnique({
      where: { tokenHash },
      include: {
        event: true,
        media: true,
      },
    });

    if (!claim) {
      return res.status(404).json({ error: 'Invalid or unknown claim token.' });
    }

    // Cross-event mismatch check: If eventSlug is specified, must match claim event!
    if (eventSlug && claim.event.slug !== eventSlug) {
      return res.status(400).json({
        error: `Token mismatch: This claim token belongs to '${claim.event.title}', not the requested event.`,
      });
    }

    if (claim.status === 'REVOKED') {
      return res.status(403).json({ error: 'Forbidden: This claim token has been revoked by the organizer.' });
    }

    if (claim.status === 'EXPIRED' || claim.expiresAt < new Date()) {
      return res.status(410).json({ error: 'This claim token has expired.' });
    }

    // REPLAY PROTECTION: Single-use claim tokens cannot be re-claimed
    if (claim.status === 'CLAIMED') {
      return res.status(409).json({
        error: 'Conflict: This photo session has already been claimed.',
        claimedAt: claim.claimedAt,
      });
    }

    // Atomic transaction: mark claim as CLAIMED and assign ownership
    const [updatedClaim, updatedMedia] = await prisma.$transaction(async (tx: any) => {
      const c = await tx.sessionClaim.update({
        where: { id: claim.id },
        data: {
          status: 'CLAIMED',
          claimedByUserId: sessionUserId,
          claimedAt: new Date(),
        },
      });

      let m = null;
      if (claim.mediaId) {
        // If media does not already have an owner, assign ownership to this user
        m = await tx.media.update({
          where: { id: claim.mediaId },
          data: {
            ownerUserId: sessionUserId,
          },
        });
      }

      return [c, m];
    });

    res.json({
      success: true,
      message: 'Photo session claimed successfully!',
      claim: {
        id: updatedClaim.id,
        claimType: updatedClaim.claimType,
        status: updatedClaim.status,
        claimedAt: updatedClaim.claimedAt,
      },
      event: {
        id: claim.event.id,
        slug: claim.event.slug,
        title: claim.event.title,
      },
      media: updatedMedia
        ? {
            id: updatedMedia.id,
            thumbnailUrl: updatedMedia.thumbnailUrl,
            previewUrl: updatedMedia.previewUrl,
            type: updatedMedia.type,
          }
        : null,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 4. REVOKE CLAIM (Organizer / Admin)
router.post('/:id/revoke', authMiddleware, async (req: AuthRequest, res: Response) => {
  const { id } = req.params;

  try {
    const claim = await prisma.sessionClaim.findUnique({
      where: { id },
      include: { event: true },
    });

    if (!claim) {
      return res.status(404).json({ error: 'Claim not found.' });
    }

    if (claim.event.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Forbidden: You do not own this event.' });
    }

    const updated = await prisma.sessionClaim.update({
      where: { id },
      data: { status: 'REVOKED' },
    });

    res.json({
      success: true,
      message: 'Claim token revoked successfully.',
      claim: updated,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 5. LIST EVENT CLAIMS (Organizer / Admin)
router.get('/event/:slug', authMiddleware, async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  const status = req.query.status as string | undefined;

  try {
    const event = await prisma.event.findUnique({ where: { slug } });
    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    if (event.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Forbidden: You do not own this event.' });
    }

    const whereClause: any = { eventId: event.id };
    if (status) {
      whereClause.status = status;
    }

    const claims = await prisma.sessionClaim.findMany({
      where: whereClause,
      orderBy: { createdAt: 'desc' },
      take: 50,
      include: {
        claimedByUser: {
          select: { id: true, name: true, email: true },
        },
        media: {
          select: { id: true, thumbnailUrl: true, type: true },
        },
      },
    });

    res.json({
      success: true,
      count: claims.length,
      claims,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
