import { Router, Request, Response } from 'express';
import fs from 'fs';
import path from 'path';
import busboy from 'busboy';
import crypto, { randomUUID } from 'crypto';
import { prisma } from '../prisma.js';
import { ORIGINALS_DIR } from '../config.js';
import { processPhotoMedia, processVideoMedia } from '../services/storage.js';
import { getEffectiveGDriveConfig, getGDriveAuthMode, isGDriveConfigured } from '../services/gdriveService.js';
import { authMiddleware, optionalAuth, requireRole, AuthRequest } from '../middleware/auth.js';
import { recordAuditLog } from '../services/systemService.js';
import { computeSimilarityScore as computeSimilarityScoreShared, fetchMergedPersonalMedia } from '../services/personalMediaService.js';
import {
  countPublishedBoothSessions,
  listEventPublicBoothSessions,
  servePublicBoothAssetFile,
  streamPublicBoothZip,
} from '../services/boothPublicGalleryService.js';

const router = Router();
const recentFaceSearchLogAt = new Map<string, number>();

// Legacy slug compatibility: transparently map old 'powerplay-photobooth' URLs to 'powerplay-3'
router.param('slug', async (req, _res, next, slug) => {
  if (slug === 'powerplay-photobooth') {
    try {
      const legacy = await prisma.event.findUnique({ where: { slug: 'powerplay-photobooth' }, select: { id: true } });
      if (!legacy) {
        const canonical = await prisma.event.findUnique({ where: { slug: 'powerplay-3' }, select: { id: true } });
        if (canonical) {
          req.params.slug = 'powerplay-3';
        }
      }
    } catch {}
  }
  next();
});

// Calibrate ArcFace cosine distance into intuitive visual similarity score percentage (0-100%).
// Note: This is an empirical similarity score to assist photo discovery, not a verified probability of legal identity.
export const computeSimilarityScore = computeSimilarityScoreShared;
export const computeArcFaceConfidence = computeSimilarityScoreShared;

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export const PUBLIC_ORGANIZER_SELECT = {
  id: true,
  name: true,
  avatarUrl: true,
};

// Central authorization helper for Event access rules across PUBLIC, UNLISTED, and INVITED_ONLY
export async function checkEventAccess(
  event: { id: string; isPublic: boolean; accessMode?: string | null; accessKey?: string | null; organizerId: string },
  user?: { userId: string; role: string } | null,
  providedKey?: string | null
): Promise<{ allowed: boolean; reason?: string; isMember?: boolean; isOwner?: boolean }> {
  // 1. Admin always has full access
  if (user?.role === 'ADMIN') {
    return { allowed: true, isOwner: true };
  }

  // 2. Event organizer / owner always has full access
  if (user?.userId && user.userId === event.organizerId) {
    return { allowed: true, isOwner: true };
  }

  const mode = event.accessMode || (event.isPublic ? 'PUBLIC' : 'INVITED_ONLY');

  // 3. PUBLIC mode
  if (mode === 'PUBLIC' && event.isPublic) {
    return { allowed: true };
  }

  // 4. UNLISTED mode
  if (mode === 'UNLISTED') {
    if (providedKey && event.accessKey && providedKey === event.accessKey) {
      return { allowed: true };
    }
    if (user?.userId) {
      const member = await prisma.eventMember.findUnique({
        where: { eventId_userId: { eventId: event.id, userId: user.userId } },
      });
      if (member) return { allowed: true, isMember: true };
    }
    return { allowed: false, reason: 'Invalid or missing access key for unlisted event.' };
  }

  // 5. INVITED_ONLY mode: Unlisted bearer links NEVER grant access; caller must have authenticated membership
  if (!user?.userId) {
    return { allowed: false, reason: 'Authentication required for private event.' };
  }

  const member = await prisma.eventMember.findUnique({
    where: { eventId_userId: { eventId: event.id, userId: user.userId } },
  });

  if (member) {
    return { allowed: true, isMember: true };
  }

  return { allowed: false, reason: 'Forbidden: You are not an invited member of this private event.' };
}

// 1. GET ALL EVENTS (Public listings only expose intended public fields, no organizer emails)
router.get('/', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const callerId = req.user?.userId;
    const isAdmin = req.user?.role === 'ADMIN';

    // Show public events, plus caller's own private/unlisted events and events where caller is an accepted member
    const whereClause: any = isAdmin
      ? {}
      : callerId
      ? {
          OR: [
            { isPublic: true, accessMode: 'PUBLIC' },
            { organizerId: callerId },
            { members: { some: { userId: callerId } } },
          ],
        }
      : { isPublic: true, accessMode: 'PUBLIC' };

    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;
    if (search) {
      whereClause.AND = [
        {
          OR: [
            { title: { contains: search, mode: 'insensitive' } },
            { location: { contains: search, mode: 'insensitive' } },
            { description: { contains: search, mode: 'insensitive' } },
          ],
        },
      ];
    }

    const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
    const hasPaginationParam = req.query.page !== undefined || req.query.limit !== undefined;
    const limit = hasPaginationParam
      ? Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 12))
      : undefined;

    const [total, events] = await Promise.all([
      prisma.event.count({ where: whereClause }),
      prisma.event.findMany({
        where: whereClause,
        include: {
          collection: { select: { id: true, slug: true, title: true } },
          organizer: { select: PUBLIC_ORGANIZER_SELECT },
          _count: { select: { media: true } },
        },
        orderBy: { createdAt: 'desc' },
        ...(limit ? { skip: (page - 1) * limit, take: limit } : {}),
      }),
    ]);

    const effectiveLimit = limit || total;
    const totalPages = effectiveLimit > 0 ? Math.ceil(total / effectiveLimit) : 1;

    res.json({
      success: true,
      count: events.length,
      total,
      page,
      limit: effectiveLimit,
      totalPages,
      hasMore: page < totalPages,
      items: events.map((e) => ({
        ...e,
        mediaCount: e._count.media,
      })),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 2. GET EVENT DETAILS BY SLUG
router.get('/:slug', optionalAuth, async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  try {
    const event = await prisma.event.findUnique({
      where: { slug },
      include: {
        collection: { select: { id: true, slug: true, title: true, description: true } },
        organizer: { select: PUBLIC_ORGANIZER_SELECT },
        _count: { select: { media: true } },
      },
    });

    if (!event) {
      return res.status(404).json({ error: 'Event not found' });
    }

    // Permission check across PUBLIC, UNLISTED, and INVITED_ONLY modes
    const accessKey = (req.query.accessKey as string) || (req.headers['x-event-key'] as string);
    const access = await checkEventAccess(event as any, req.user, accessKey);
    if (!access.allowed) {
      return res.status(403).json({ error: access.reason || 'Access denied. This event is private.' });
    }

    const [photosCount, videosCount, photoboothCount] = await Promise.all([
      prisma.media.count({ where: { eventId: event.id, type: 'PHOTO', isBoothMedia: false } }),
      prisma.media.count({ where: { eventId: event.id, type: 'VIDEO', isBoothMedia: false } }),
      countPublishedBoothSessions(event.id),
    ]);

    res.json({
      success: true,
      event: {
        ...event,
        accessKey: access.isOwner ? event.accessKey : undefined,
        isMember: Boolean(access.isMember),
        isOwner: Boolean(access.isOwner),
        mediaCount: photosCount + videosCount,
        photosCount,
        videosCount,
        photoboothCount,
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 3. CREATE EVENT (Requires ORGANIZER or ADMIN; derives identity from session)
router.post('/', authMiddleware, requireRole(['ORGANIZER', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { title, description, location, date, coverUrl, isPublic, accessMode, collectionId, retentionDays, retentionPolicy } = req.body;

    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Event title is required.' });
    }

    // Derive identity from session (only ADMIN can specify a different organizerId)
    const finalOrgId =
      req.user!.role === 'ADMIN' && req.body.organizerId ? req.body.organizerId : req.user!.userId;

    // Determine accessMode and public status
    let finalAccessMode = accessMode || (isPublic === false ? 'INVITED_ONLY' : 'PUBLIC');
    if (!['PUBLIC', 'UNLISTED', 'INVITED_ONLY'].includes(finalAccessMode)) {
      finalAccessMode = 'PUBLIC';
    }
    const finalIsPublic = finalAccessMode === 'PUBLIC';
    const accessKey = finalAccessMode === 'UNLISTED' ? randomUUID().replace(/-/g, '') : null;

    // If attaching to a collection, verify caller owns that collection (or is ADMIN)
    if (collectionId) {
      const collection = await prisma.collection.findUnique({ where: { id: collectionId } });
      if (!collection) {
        return res.status(404).json({ error: 'Target collection not found.' });
      }
      if (collection.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
        return res.status(403).json({
          error: 'Forbidden: You cannot attach an event to a collection owned by another organizer.',
        });
      }
    }

    let baseSlug = slugify(title);
    if (!baseSlug) baseSlug = `event-${Date.now()}`;
    let uniqueSlug = baseSlug;
    let counter = 1;
    while (await prisma.event.findUnique({ where: { slug: uniqueSlug } })) {
      uniqueSlug = `${baseSlug}-${counter++}`;
    }

    const retDays = retentionDays ? parseInt(retentionDays, 10) : 30;
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + retDays);

    const event = await prisma.event.create({
      data: {
        slug: uniqueSlug,
        title: title.trim(),
        description: description ? description.trim() : null,
        location: location ? location.trim() : null,
        date: date ? new Date(date) : new Date(),
        coverUrl: coverUrl || null,
        isPublic: finalIsPublic,
        accessMode: finalAccessMode,
        accessKey,
        organizerId: finalOrgId,
        collectionId: collectionId || null,
        retentionDays: retDays,
        retentionPolicy: retentionPolicy || 'STANDARD_30_DAYS',
        expiresAt,
      },
      include: {
        collection: true,
        organizer: { select: PUBLIC_ORGANIZER_SELECT },
      },
    });

    res.status(201).json({ success: true, event });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 4. UPDATE EVENT (Only Event Owner or ADMIN)
router.put('/:slug', authMiddleware, requireRole(['ORGANIZER', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  try {
    const event = await prisma.event.findUnique({ where: { slug } });
    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    // Ownership boundary check
    if (event.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({
        error: 'Forbidden: You cannot modify an event created by another organizer.',
      });
    }

    const { title, description, location, date, coverUrl, isPublic, accessMode, collectionId } = req.body;

    let newAccessMode = accessMode;
    let newIsPublic = isPublic !== undefined ? Boolean(isPublic) : undefined;
    let newAccessKey = undefined;

    if (newAccessMode) {
      if (!['PUBLIC', 'UNLISTED', 'INVITED_ONLY'].includes(newAccessMode)) {
        newAccessMode = 'PUBLIC';
      }
      newIsPublic = newAccessMode === 'PUBLIC';
      if (newAccessMode === 'UNLISTED') {
        newAccessKey = event.accessKey || randomUUID().replace(/-/g, '');
      } else {
        newAccessKey = null;
      }
    } else if (newIsPublic !== undefined) {
      newAccessMode = newIsPublic ? 'PUBLIC' : 'INVITED_ONLY';
      newAccessKey = null;
    }

    // If changing collection, verify ownership of new collection
    if (collectionId !== undefined && collectionId !== null && collectionId !== event.collectionId) {
      const collection = await prisma.collection.findUnique({ where: { id: collectionId } });
      if (!collection) {
        return res.status(404).json({ error: 'Target collection not found.' });
      }
      if (collection.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
        return res.status(403).json({
          error: 'Forbidden: You cannot attach an event to a collection owned by another organizer.',
        });
      }
    }

    const updated = await prisma.event.update({
      where: { id: event.id },
      data: {
        title: title ? title.trim() : undefined,
        description: description !== undefined ? (description ? description.trim() : null) : undefined,
        location: location !== undefined ? (location ? location.trim() : null) : undefined,
        date: date ? new Date(date) : undefined,
        coverUrl: coverUrl !== undefined ? coverUrl : undefined,
        isPublic: newIsPublic,
        accessMode: newAccessMode,
        accessKey: newAccessKey,
        collectionId: collectionId !== undefined ? collectionId : undefined,
      },
      include: {
        collection: true,
        organizer: { select: PUBLIC_ORGANIZER_SELECT },
      },
    });

    res.json({ success: true, event: updated });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 5. DELETE EVENT (Only Event Owner or ADMIN)
router.delete('/:slug', authMiddleware, requireRole(['ORGANIZER', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  try {
    const event = await prisma.event.findUnique({ where: { slug } });
    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    // Ownership boundary check
    if (event.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({
        error: 'Forbidden: You cannot delete an event created by another organizer.',
      });
    }

    await prisma.event.delete({ where: { id: event.id } });
    res.json({ success: true, message: 'Event successfully deleted.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 6. GET ALL MEDIA IN EVENT (Supports Drive-style folders, search, sorting, and stable progressive scroll)
router.get('/:slug/media', optionalAuth, async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  const page = Math.max(1, parseInt(req.query.page as string) || 1);
  const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string) || 30));
  const skip = (page - 1) * limit;
  const type = req.query.type as string | undefined;
  const rawFolder = typeof req.query.folder === 'string' ? req.query.folder.trim().replace(/^\/+|\/+$/g, '') : '';
  const rawSearch = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const sort = typeof req.query.sort === 'string' ? req.query.sort.trim() : 'newest';

  try {
    const event = await prisma.event.findUnique({ where: { slug } });
    if (!event) {
      return res.status(404).json({ error: 'Event not found' });
    }

    // Permission check across PUBLIC, UNLISTED, and INVITED_ONLY modes
    const accessKey = (req.query.accessKey as string) || (req.headers['x-event-key'] as string);
    const access = await checkEventAccess(event as any, req.user, accessKey);
    if (!access.allowed) {
      if (!req.user && access.reason?.includes('Authentication')) {
        return res.status(401).json({ error: 'Authentication required to access private event media.' });
      }
      return res.status(403).json({ error: access.reason || 'Access denied to private event media.' });
    }

    const includeBooth = req.query.includeBooth === '1';
    const andConditions: any[] = [{ eventId: event.id }];
    if (!includeBooth) {
      andConditions.push({ isBoothMedia: false });
    }
    if (type === 'PHOTO' || type === 'VIDEO') {
      andConditions.push({ type });
    }
    if (rawFolder) {
      if (rawFolder === '__ROOT__') {
        andConditions.push({
          OR: [
            { originalName: null },
            { NOT: { originalName: { contains: '/' } } },
          ],
        });
      } else {
        andConditions.push({
          originalName: { startsWith: `${rawFolder}/`, mode: 'insensitive' },
        });
      }
    }
    if (rawSearch) {
      andConditions.push({
        originalName: { contains: rawSearch, mode: 'insensitive' },
      });
    }

    const whereClause = andConditions.length === 1 ? andConditions[0] : { AND: andConditions };

    let orderBy: any;
    switch (sort) {
      case 'oldest':
        orderBy = [{ createdAt: 'asc' }, { id: 'asc' }];
        break;
      case 'name_asc':
        orderBy = [{ originalName: 'asc' }, { id: 'asc' }];
        break;
      case 'name_desc':
        orderBy = [{ originalName: 'desc' }, { id: 'desc' }];
        break;
      case 'size_desc':
        orderBy = [{ originalSize: 'desc' }, { id: 'desc' }];
        break;
      case 'newest':
      default:
        orderBy = [{ createdAt: 'desc' }, { id: 'desc' }];
        break;
    }

    const [total, items] = await Promise.all([
      prisma.media.count({ where: whereClause }),
      prisma.media.findMany({
        where: whereClause,
        orderBy,
        skip,
        take: limit,
      }),
    ]);

    // Compute immediate Drive-style child folders on page 1 (fast lightweight projection)
    let folders: Array<{
      name: string;
      path: string;
      totalCount: number;
      photoCount: number;
      videoCount: number;
      coverUrl: string | null;
    }> = [];

    if (page === 1 && !rawSearch && rawFolder !== '__ROOT__') {
      const folderWhere: any = {
        eventId: event.id,
        ...(includeBooth ? {} : { isBoothMedia: false }),
        originalName: rawFolder
          ? { startsWith: `${rawFolder}/`, mode: 'insensitive' }
          : { contains: '/' },
      };
      if (type === 'PHOTO' || type === 'VIDEO') {
        folderWhere.type = type;
      }

      const nameRows = await prisma.media.findMany({
        where: folderWhere,
        select: { originalName: true, type: true, thumbnailUrl: true },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      });

      const prefixLower = rawFolder ? `${rawFolder.toLowerCase()}/` : '';
      const folderMap = new Map<
        string,
        { name: string; path: string; totalCount: number; photoCount: number; videoCount: number; coverUrl: string | null }
      >();

      for (const row of nameRows) {
        const full = (row.originalName || '').replace(/^\/+|\/+$/g, '');
        if (!full) continue;
        const remainder = prefixLower
          ? full.toLowerCase().startsWith(prefixLower)
            ? full.slice(prefixLower.length)
            : ''
          : full;
        if (!remainder.includes('/')) continue;
        const childName = remainder.split('/')[0].trim();
        if (!childName) continue;
        const childPath = rawFolder ? `${rawFolder}/${childName}` : childName;
        const key = childPath.toLowerCase();
        let entry = folderMap.get(key);
        if (!entry) {
          entry = {
            name: childName,
            path: childPath,
            totalCount: 0,
            photoCount: 0,
            videoCount: 0,
            coverUrl: row.thumbnailUrl || null,
          };
          folderMap.set(key, entry);
        }
        entry.totalCount += 1;
        if (row.type === 'VIDEO') entry.videoCount += 1;
        else entry.photoCount += 1;
        if (!entry.coverUrl && row.thumbnailUrl) entry.coverUrl = row.thumbnailUrl;
      }

      folders = Array.from(folderMap.values()).sort((a, b) =>
        a.name.localeCompare(b.name, undefined, { numeric: true, sensitivity: 'base' })
      );
    }

    let favSet = new Set<number>();
    let feedbackMap = new Map<number, string>();
    if (req.user?.userId && items.length > 0) {
      const mediaIdList = items.map((m) => m.id);
      const [favs, fbs] = await Promise.all([
        prisma.userFavorite.findMany({
          where: { userId: req.user.userId, mediaId: { in: mediaIdList } },
          select: { mediaId: true },
        }),
        prisma.matchFeedback.findMany({
          where: { userId: req.user.userId, mediaId: { in: mediaIdList } },
          select: { mediaId: true, feedback: true },
        }),
      ]);
      favSet = new Set(favs.map((f) => f.mediaId));
      feedbackMap = new Map(fbs.map((f) => [f.mediaId, f.feedback]));
    }

    const totalPages = Math.max(1, Math.ceil(total / limit));
    res.json({
      success: true,
      total,
      page,
      limit,
      totalPages,
      hasMore: page < totalPages,
      folder: rawFolder || null,
      folders,
      items: items.map((m) => ({
        ...m,
        isFavorited: favSet.has(m.id),
        userFeedback: feedbackMap.get(m.id) || null,
      })),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 6b. GET SINGLE MEDIA ITEM BY ID (Supports Google Drive-style direct per-file URLs: ?file=<id>)
router.get('/:slug/media/:mediaId', optionalAuth, async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  const mediaId = parseInt(req.params.mediaId, 10);
  if (Number.isNaN(mediaId) || mediaId <= 0) {
    return res.status(400).json({ error: 'Invalid media ID' });
  }

  const rawFolder = typeof req.query.folder === 'string' ? req.query.folder.trim().replace(/^\/+|\/+$/g, '') : '';

  try {
    const event = await prisma.event.findUnique({ where: { slug } });
    if (!event) {
      return res.status(404).json({ error: 'Event not found' });
    }

    const accessKey = (req.query.accessKey as string) || (req.headers['x-event-key'] as string);
    const access = await checkEventAccess(event as any, req.user, accessKey);
    if (!access.allowed) {
      if (!req.user && access.reason?.includes('Authentication')) {
        return res.status(401).json({ error: 'Authentication required to access private event media.' });
      }
      return res.status(403).json({ error: access.reason || 'Access denied to private event media.' });
    }

    const item = await prisma.media.findFirst({
      where: { id: mediaId, eventId: event.id },
    });
    if (!item) {
      return res.status(404).json({ error: 'Media item not found in this event' });
    }

    let isFavorited = false;
    let userFeedback: string | null = null;
    if (req.user?.userId) {
      const [fav, fb] = await Promise.all([
        prisma.userFavorite.findFirst({
          where: { userId: req.user.userId, mediaId: item.id },
          select: { mediaId: true },
        }),
        prisma.matchFeedback.findUnique({
          where: { userId_mediaId: { userId: req.user.userId, mediaId: item.id } },
          select: { feedback: true },
        }),
      ]);
      isFavorited = Boolean(fav);
      userFeedback = fb?.feedback || null;
    }

    // Resolve immediate neighbors in default newest-first order so deep links also support Prev/Next immediately
    const scopeConditions: any[] = [{ eventId: event.id }, { isBoothMedia: item.isBoothMedia }];
    if (rawFolder && rawFolder !== '__ROOT__') {
      scopeConditions.push({ originalName: { startsWith: `${rawFolder}/`, mode: 'insensitive' } });
    }

    const [prevItem, nextItem] = await Promise.all([
      prisma.media.findFirst({
        where: {
          AND: [
            ...scopeConditions,
            {
              OR: [
                { createdAt: { gt: item.createdAt } },
                { createdAt: item.createdAt, id: { gt: item.id } },
              ],
            },
          ],
        },
        orderBy: [{ createdAt: 'asc' }, { id: 'asc' }],
        select: { id: true },
      }),
      prisma.media.findFirst({
        where: {
          AND: [
            ...scopeConditions,
            {
              OR: [
                { createdAt: { lt: item.createdAt } },
                { createdAt: item.createdAt, id: { lt: item.id } },
              ],
            },
          ],
        },
        orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
        select: { id: true },
      }),
    ]);

    res.json({
      success: true,
      item: {
        ...item,
        isFavorited,
        userFeedback,
      },
      prevId: prevItem?.id ?? null,
      nextId: nextItem?.id ?? null,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 6c. PUBLIC PHOTOBOOTH GALLERY TAB ENDPOINTS (Dedicated tab, QR-Claim-like studio assets, zero PII)
router.get('/:slug/photobooth', optionalAuth, async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  const q = typeof req.query.q === 'string' ? req.query.q.trim() : '';
  const layout = typeof req.query.layout === 'string' ? req.query.layout.trim() : '';
  const sort = typeof req.query.sort === 'string' ? req.query.sort.trim() : 'newest';

  try {
    const event = await prisma.event.findUnique({ where: { slug } });
    if (!event) {
      return res.status(404).json({ error: 'Event not found' });
    }

    const accessKey = (req.query.accessKey as string) || (req.headers['x-event-key'] as string);
    const access = await checkEventAccess(event as any, req.user, accessKey);
    if (!access.allowed) {
      if (!req.user && access.reason?.includes('Authentication')) {
        return res.status(401).json({ error: 'Authentication required to access private event photobooth gallery.' });
      }
      return res.status(403).json({ error: access.reason || 'Access denied to private event photobooth gallery.' });
    }

    const sessions = await listEventPublicBoothSessions({
      eventId: event.id,
      eventSlug: event.slug,
      q,
      layout,
      sort,
    });

    res.json({
      success: true,
      total: sessions.length,
      sessions,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

router.get('/:slug/photobooth/:sessionKey/file/:folder/:filename', optionalAuth, async (req: AuthRequest, res: Response) => {
  const { slug, sessionKey, folder, filename } = req.params;
  try {
    const event = await prisma.event.findUnique({ where: { slug } });
    if (!event) {
      return res.status(404).json({ error: 'Event not found' });
    }

    const accessKey = (req.query.accessKey as string) || (req.headers['x-event-key'] as string);
    const access = await checkEventAccess(event as any, req.user, accessKey);
    if (!access.allowed) {
      return res.status(403).json({ error: access.reason || 'Access denied.' });
    }

    await servePublicBoothAssetFile({
      eventId: event.id,
      eventSlug: event.slug,
      sessionKey,
      folder,
      filename,
      req,
      res,
    });
  } catch (err: any) {
    if (!res.headersSent) {
      res.status(500).json({ error: err.message });
    }
  }
});

router.get('/:slug/photobooth/:sessionKey/download-all', optionalAuth, async (req: AuthRequest, res: Response) => {
  const { slug, sessionKey } = req.params;
  try {
    const event = await prisma.event.findUnique({ where: { slug } });
    if (!event) {
      return res.status(404).json({ error: 'Event not found' });
    }

    const accessKey = (req.query.accessKey as string) || (req.headers['x-event-key'] as string);
    const access = await checkEventAccess(event as any, req.user, accessKey);
    if (!access.allowed) {
      return res.status(403).json({ error: access.reason || 'Access denied.' });
    }

    await streamPublicBoothZip({
      eventId: event.id,
      eventSlug: event.slug,
      sessionKey,
      res,
    });
  } catch (err: any) {
    if (!res.headersSent) {
      res.status(500).json({ error: err.message });
    }
  }
});

// 7. EVENT FACE MATCHING: Authenticated & Session Derived
router.get('/:slug/my-media', authMiddleware, async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  const sensitivity = parseFloat((req.query.sensitivity as string) || '0.50');
  const sessionUserId = req.user!.userId;

  // Security: Never allow client to query another user's matches
  if (req.query.userId && req.query.userId !== sessionUserId && req.user!.role !== 'ADMIN') {
    return res.status(403).json({
      error: 'Forbidden: You cannot query matched media for another participant.',
    });
  }

  const userId = sessionUserId;

  try {
    const event = await prisma.event.findUnique({ where: { slug } });
    if (!event) {
      return res.status(404).json({ error: 'Event not found' });
    }

    // Permission check across PUBLIC, UNLISTED, and INVITED_ONLY modes
    const accessKey = (req.query.accessKey as string) || (req.headers['x-event-key'] as string);
    const access = await checkEventAccess(event as any, req.user, accessKey);
    if (!access.allowed) {
      return res.status(403).json({ error: access.reason || 'Access denied to private event media.' });
    }

    const result = await fetchMergedPersonalMedia({
      userId,
      sensitivity,
      eventId: event.id,
      strictConsent: true,
      includeRoleInUser: false,
    });

    if (result.status !== 200) {
      return res.status(result.status).json(result.body);
    }

    const items = result.body.items || [];
    const user = result.body.user;

    // Record face search report entry for Admin Face Index Report (throttled per user+event to once/60s)
    if (user?.hasScannedFace) {
      const searchLogKey = `${userId}:${event.id}`;
      const nowMs = Date.now();
      const lastLogged = recentFaceSearchLogAt.get(searchLogKey) || 0;
      if (nowMs - lastLogged >= 60_000) {
        recentFaceSearchLogAt.set(searchLogKey, nowMs);
        void recordAuditLog('FACE_SEARCH', {
          userId,
          userEmail: user.email,
          ipAddress: req.ip || req.socket.remoteAddress || 'unknown',
          details: {
            eventId: event.id,
            eventSlug: event.slug,
            matchedCount: items.length,
            sensitivity,
          },
        }).catch(() => {});
      }
    }

    res.json({
      ...result.body,
      eventSlug: event.slug,
      eventTitle: event.title,
    });
  } catch (err: any) {
    console.error('Error in /events/:slug/my-media:', err);
    res.status(500).json({ error: err.message });
  }
});

// 7b. Event Match Feedback Summary (Organizer & Admin Only)
// Aggregates confirmed vs rejected participant match feedback without exposing private individual biometrics
router.get('/:slug/feedback-summary', authMiddleware, async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  try {
    const event = await prisma.event.findUnique({ where: { slug } });
    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    if (event.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Forbidden: You do not own this event.' });
    }

    const [totalFeedback, confirmedCount, rejectedCount] = await Promise.all([
      prisma.matchFeedback.count({ where: { eventId: event.id } }),
      prisma.matchFeedback.count({ where: { eventId: event.id, feedback: 'CONFIRMED' } }),
      prisma.matchFeedback.count({ where: { eventId: event.id, feedback: 'REJECTED' } }),
    ]);

    const confirmationRate = totalFeedback > 0 ? Math.round((confirmedCount / totalFeedback) * 100) : 0;

    res.json({
      success: true,
      eventId: event.id,
      eventSlug: event.slug,
      totalFeedback,
      confirmedCount,
      rejectedCount,
      confirmationRate,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 7bb. RECORD EVENT ANALYTICS METRIC (Visitor / Attendee Telemetry)
// Bounded, privacy-preserving aggregated counters (VISIT, SEARCH_ATTEMPT, SEARCH_MATCH, DOWNLOAD, BOOTH_COMPLETE)
const VALID_ANALYTICS_METRICS = ['VISIT', 'SEARCH_ATTEMPT', 'SEARCH_MATCH', 'DOWNLOAD', 'BOOTH_COMPLETE'] as const;

router.post('/:slug/analytics/record', optionalAuth, async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  const rawMetric = (req.body?.metric || req.body?.metricName || '').toString().toUpperCase().trim();
  const accessKey = (req.query.accessKey as string) || req.body?.accessKey;

  if (!VALID_ANALYTICS_METRICS.includes(rawMetric as any)) {
    return res.status(400).json({
      error: `Invalid metric name. Allowed values: ${VALID_ANALYTICS_METRICS.join(', ')}`,
    });
  }

  try {
    const event = await prisma.event.findUnique({
      where: { slug },
      select: { id: true, isPublic: true, accessMode: true, accessKey: true, organizerId: true },
    });

    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    const access = await checkEventAccess(event as any, req.user, accessKey);
    if (!access.allowed) {
      return res.status(403).json({ error: 'Forbidden: You do not have access to record metrics for this event.' });
    }

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    await prisma.eventAnalytics.upsert({
      where: {
        eventId_metricDate_metricName: {
          eventId: event.id,
          metricDate: today,
          metricName: rawMetric,
        },
      },
      create: {
        eventId: event.id,
        metricDate: today,
        metricName: rawMetric,
        count: 1,
      },
      update: {
        count: { increment: 1 },
      },
    });

    res.json({
      success: true,
      recorded: true,
      metric: rawMetric,
      date: today.toISOString().split('T')[0],
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 7bc. GET AGGREGATE ORGANIZER ANALYTICS (Organizer & Admin Only)
// Complete aggregated reporting: visits, searches, matches, downloads, booth completions, feedback, claims
router.get('/:slug/analytics', authMiddleware, async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  try {
    const event = await prisma.event.findUnique({
      where: { slug },
      select: { id: true, slug: true, title: true, isPublic: true, accessMode: true, organizerId: true },
    });

    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    if (event.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({
        error: 'Forbidden: You do not have permission to view analytics for this event.',
      });
    }

    const today = new Date();
    today.setUTCHours(0, 0, 0, 0);

    // 1. Media counts
    const [totalMedia, processedMedia, pendingMedia] = await Promise.all([
      prisma.media.count({ where: { eventId: event.id } }),
      prisma.media.count({ where: { eventId: event.id, aiStatus: 'DONE' } }),
      prisma.media.count({ where: { eventId: event.id, aiStatus: { in: ['PENDING', 'PROCESSING'] } } }),
    ]);

    // 2. Aggregate analytics grouped by metric_name
    const metricTotals = await prisma.eventAnalytics.groupBy({
      by: ['metricName'],
      where: { eventId: event.id },
      _sum: { count: true },
    });

    const totalsMap: Record<string, number> = {};
    for (const item of metricTotals) {
      totalsMap[item.metricName] = item._sum.count || 0;
    }

    // 3. Today's visits
    const todayVisitRecord = await prisma.eventAnalytics.findUnique({
      where: {
        eventId_metricDate_metricName: {
          eventId: event.id,
          metricDate: today,
          metricName: 'VISIT',
        },
      },
    });

    // 4. Match feedback
    const [totalFeedback, confirmedFeedback, rejectedFeedback] = await Promise.all([
      prisma.matchFeedback.count({ where: { eventId: event.id } }),
      prisma.matchFeedback.count({ where: { eventId: event.id, feedback: 'CONFIRMED' } }),
      prisma.matchFeedback.count({ where: { eventId: event.id, feedback: 'REJECTED' } }),
    ]);

    // 5. Session claims
    const [totalClaims, claimedCount, activeClaims, expiredClaims] = await Promise.all([
      prisma.sessionClaim.count({ where: { eventId: event.id } }),
      prisma.sessionClaim.count({ where: { eventId: event.id, status: 'CLAIMED' } }),
      prisma.sessionClaim.count({ where: { eventId: event.id, status: 'ACTIVE', expiresAt: { gt: new Date() } } }),
      prisma.sessionClaim.count({
        where: {
          eventId: event.id,
          OR: [
            { status: 'EXPIRED' },
            { status: 'ACTIVE', expiresAt: { lte: new Date() } },
          ],
        },
      }),
    ]);

    // 6. Daily timeseries for past 14 days
    const daysCount = 14;
    const sinceDate = new Date();
    sinceDate.setUTCHours(0, 0, 0, 0);
    sinceDate.setUTCDate(sinceDate.getUTCDate() - (daysCount - 1));

    const recentRecords = await prisma.eventAnalytics.findMany({
      where: {
        eventId: event.id,
        metricDate: { gte: sinceDate },
      },
      orderBy: { metricDate: 'asc' },
    });

    const dailyMap = new Map<string, { visits: number; searches: number; matches: number; downloads: number; boothSessions: number }>();
    for (let i = 0; i < daysCount; i++) {
      const d = new Date(sinceDate);
      d.setUTCDate(d.getUTCDate() + i);
      const key = d.toISOString().split('T')[0];
      dailyMap.set(key, { visits: 0, searches: 0, matches: 0, downloads: 0, boothSessions: 0 });
    }

    for (const r of recentRecords) {
      const key = r.metricDate.toISOString().split('T')[0];
      const entry = dailyMap.get(key);
      if (entry) {
        if (r.metricName === 'VISIT') entry.visits += r.count;
        if (r.metricName === 'SEARCH_ATTEMPT') entry.searches += r.count;
        if (r.metricName === 'SEARCH_MATCH') entry.matches += r.count;
        if (r.metricName === 'DOWNLOAD') entry.downloads += r.count;
        if (r.metricName === 'BOOTH_COMPLETE') entry.boothSessions += r.count;
      }
    }

    const dailyTrends = Array.from(dailyMap.entries()).map(([date, counts]) => ({
      date,
      ...counts,
    }));

    const searchAttempts = totalsMap['SEARCH_ATTEMPT'] || 0;
    const searchMatches = totalsMap['SEARCH_MATCH'] || 0;
    const searchCompletionRate = searchAttempts > 0 ? Math.round((searchMatches / searchAttempts) * 100) : 0;
    const confirmationRate = totalFeedback > 0 ? Math.round((confirmedFeedback / totalFeedback) * 100) : 0;

    const summary = {
      media: {
        total: totalMedia,
        processed: processedMedia,
        pending: pendingMedia,
      },
      visits: {
        total: totalsMap['VISIT'] || 0,
        today: todayVisitRecord?.count || 0,
      },
      searches: {
        attempts: searchAttempts,
        matches: searchMatches,
        completionRate: searchCompletionRate,
      },
      downloads: {
        total: totalsMap['DOWNLOAD'] || 0,
      },
      booth: {
        completedSessions: totalsMap['BOOTH_COMPLETE'] || 0,
      },
      claims: {
        total: totalClaims,
        claimed: claimedCount,
        active: activeClaims,
        expired: expiredClaims,
      },
      feedback: {
        total: totalFeedback,
        confirmed: confirmedFeedback,
        rejected: rejectedFeedback,
        confirmationRate,
      },
    };

    const definitions = {
      visits: 'Total and today page impressions recorded on the event gallery page.',
      searches: 'Face-scan discovery searches performed by attendees to find candidate photos.',
      searchMatches: 'Searches that successfully identified one or more candidate matching photos.',
      searchCompletionRate: 'Percentage of initiated searches that yielded candidate matches.',
      downloads: 'Total individual media and batch ZIP export downloads initiated by attendees.',
      booth: 'Completed and downloaded web photobooth sessions associated with this event.',
      claims: 'QR retrieval tokens generated, active, expired, or claimed by attendee accounts.',
      feedback: 'Consented participant validations confirming (“This is me”) or rejecting (“Not me”) candidate matches.',
      privacyNote: 'All metrics are strictly aggregated without biometric feature vectors or participant tracking histories.',
    };

    // If CSV export is requested, respond with CSV format
    if (req.query.format === 'csv') {
      let csv = 'Date,Visits,Search Attempts,Search Matches,Downloads,Booth Sessions\r\n';
      for (const row of dailyTrends) {
        csv += `${row.date},${row.visits},${row.searches},${row.matches},${row.downloads},${row.boothSessions}\r\n`;
      }
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="${event.slug}-analytics.csv"`);
      return res.send(csv);
    }

    res.json({
      success: true,
      event: {
        id: event.id,
        slug: event.slug,
        title: event.title,
        isPublic: event.isPublic,
        accessMode: event.accessMode,
      },
      summary,
      dailyTrends,
      definitions,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

const VALID_LAYOUTS = ['4-cut', 'a5-collage', 'a5-grid-4', 'a5-trio', 'a5-cinema-3', 'a5-spotlight-5', 'a5-duo-strip', '2-cut', 'polaroid', 'grid-4', 'wide-3'];
const VALID_STYLES = [
  'powerplay-a5-sunburst', 'powerplay-a5-pastel', 'powerplay-a5-berry', 'powerplay-a5-meadow',
  'powerplay-a5-bendahara', 'powerplay-a5-logistik', 'powerplay-a5-media', 'powerplay-a5-humas',
  'powerplay-a5-performers', 'powerplay-a5-retro-cream',
  'powerplay-arcade', 'powerplay-cream', 'powerplay-lenong', 'powerplay-ondel',
  'powerplay-indigo', 'powerplay-tanjidor', 'powerplay-pasar-malam', 'powerplay-batik',
  'powerplay-monas', 'powerplay-kembang', 'powerplay-galeri', 'powerplay-ungu',
  'spotify-player', 'cinema-ticket', 'baroque-gold', 'pixel-arcade', 'denim-checker',
  'scallop-pastel', 'arch-sunset', 'mega-mendung', 'espresso-luxe', 'botanical-night',
  'signature', 'film', 'ribbon', 'gingham', 'garden', 'cherry', 'journal', 'ticket', 'custom',
];
const HEX_COLOR_REGEX = /^#[0-9a-fA-F]{6}$/;

function sanitizeAssetUrl(url?: string | null): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (/^javascript:/i.test(trimmed) || /<script/i.test(trimmed)) return null;
  return trimmed;
}

// 7c. GET EVENT PHOTOBOOTH TEMPLATE
router.get('/:slug/template', optionalAuth, async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  try {
    const event = await prisma.event.findUnique({
      where: { slug },
      include: { boothTemplate: true },
    });
    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    const accessKey = (req.query.accessKey as string) || (req.headers['x-event-key'] as string);
    const access = await checkEventAccess(event as any, req.user, accessKey);
    if (!access.allowed) {
      return res.status(403).json({ error: access.reason || 'Access denied to private event.' });
    }

    if (event.boothTemplate) {
      return res.json({
        success: true,
        template: event.boothTemplate,
        isCustom: true,
      });
    }

    // Default CAM. template fallback
    res.json({
      success: true,
      template: {
        eventId: event.id,
        name: `${event.title} Photobooth`,
        layout: '4-cut',
        style: 'signature',
        defaultMode: 'MODEL_1',
        primaryColor: '#5076AE',
        backgroundColor: '#DDE9F8',
        textColor: '#304B70',
        borderColor: '#A7BEDC',
        overlayUrl: null,
        logoUrl: event.coverUrl || null,
        customTitle: event.title,
        customSubtitle: event.date ? new Date(event.date).toLocaleDateString() : 'Capture at moment',
        poseGuidance: ['Warm smile', 'Peace sign', 'Candid or silly', 'Heart hands'],
      },
      isCustom: false,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 7d. UPDATE EVENT PHOTOBOOTH TEMPLATE (Organizer & Admin Only)
router.put('/:slug/template', authMiddleware, async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  try {
    const event = await prisma.event.findUnique({ where: { slug } });
    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    if (event.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Forbidden: You do not own this event.' });
    }

    const {
      name,
      layout = '4-cut',
      style = 'signature',
      defaultMode = 'MODEL_1',
      primaryColor,
      backgroundColor,
      textColor,
      borderColor,
      overlayUrl,
      logoUrl,
      customTitle,
      customSubtitle,
      poseGuidance,
    } = req.body;

    const validDefaultMode = defaultMode === 'MODEL_2' ? 'MODEL_2' : 'MODEL_1';

    if (!VALID_LAYOUTS.includes(layout)) {
      return res.status(400).json({
        error: `Invalid layout. Allowed layouts: ${VALID_LAYOUTS.join(', ')}`,
      });
    }

    if (!VALID_STYLES.includes(style)) {
      return res.status(400).json({
        error: `Invalid style. Allowed styles: ${VALID_STYLES.join(', ')}`,
      });
    }

    for (const [colName, val] of [
      ['primaryColor', primaryColor],
      ['backgroundColor', backgroundColor],
      ['textColor', textColor],
      ['borderColor', borderColor],
    ]) {
      if (val && !HEX_COLOR_REGEX.test(val)) {
        return res.status(400).json({
          error: `Invalid ${colName} format. Must be a 6-digit hex color (e.g. #223751).`,
        });
      }
    }

    const safeOverlayUrl = sanitizeAssetUrl(overlayUrl);
    const safeLogoUrl = sanitizeAssetUrl(logoUrl);

    let cleanPoseGuidance: string[] | null = null;
    if (Array.isArray(poseGuidance)) {
      cleanPoseGuidance = poseGuidance
        .map((p) => String(p).trim().substring(0, 60))
        .filter((p) => p.length > 0)
        .slice(0, 10);
    }

    const template = await prisma.boothTemplate.upsert({
      where: { eventId: event.id },
      create: {
        eventId: event.id,
        name: (name || `${event.title} Template`).trim().substring(0, 100),
        layout,
        style,
        defaultMode: validDefaultMode,
        primaryColor: primaryColor || null,
        backgroundColor: backgroundColor || null,
        textColor: textColor || null,
        borderColor: borderColor || null,
        overlayUrl: safeOverlayUrl,
        logoUrl: safeLogoUrl,
        customTitle: customTitle ? customTitle.trim().substring(0, 120) : null,
        customSubtitle: customSubtitle ? customSubtitle.trim().substring(0, 120) : null,
        poseGuidance: cleanPoseGuidance || undefined,
      },
      update: {
        name: name ? name.trim().substring(0, 100) : undefined,
        layout,
        style,
        defaultMode: validDefaultMode,
        primaryColor: primaryColor || null,
        backgroundColor: backgroundColor || null,
        textColor: textColor || null,
        borderColor: borderColor || null,
        overlayUrl: safeOverlayUrl,
        logoUrl: safeLogoUrl,
        customTitle: customTitle !== undefined ? (customTitle ? customTitle.trim().substring(0, 120) : null) : undefined,
        customSubtitle: customSubtitle !== undefined ? (customSubtitle ? customSubtitle.trim().substring(0, 120) : null) : undefined,
        poseGuidance: cleanPoseGuidance || undefined,
        updatedAt: new Date(),
      },
    });

    res.json({
      success: true,
      message: 'Event photobooth template saved successfully.',
      template,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 7e. RESET EVENT PHOTOBOOTH TEMPLATE
router.post('/:slug/template/reset', authMiddleware, async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  try {
    const event = await prisma.event.findUnique({ where: { slug } });
    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    if (event.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({ error: 'Forbidden: You do not own this event.' });
    }

    await prisma.boothTemplate.deleteMany({ where: { eventId: event.id } });

    res.json({
      success: true,
      message: 'Event photobooth template reset to default CAM. styles.',
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 8. UPLOAD MEDIA TO SPECIFIC EVENT (Requires ORGANIZER or ADMIN & Event Ownership)
router.post('/:slug/upload', authMiddleware, requireRole(['ORGANIZER', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;

  try {
    const event = await prisma.event.findUnique({ where: { slug } });
    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    // Ownership boundary check: Organizer A cannot upload to Organizer B's event!
    if (event.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({
        error: 'Forbidden: You cannot upload photos to an event owned by another organizer.',
      });
    }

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

            let mediaExpiresAt: Date | null = event.expiresAt;
            if (!mediaExpiresAt && event.retentionDays) {
              mediaExpiresAt = new Date();
              mediaExpiresAt.setDate(mediaExpiresAt.getDate() + event.retentionDays);
            }

            const origStat = fs.statSync(originalFilePath);
            const record = await prisma.media.create({
              data: {
                eventId: event.id,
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
                expiresAt: mediaExpiresAt,
              },
            });

            resolve(record);
          } catch (err) {
            console.error(`Error processing event media file ${filename}:`, err);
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
          eventId: event.id,
          eventSlug: event.slug,
          count: results.length,
          items: results,
        });
      } catch (err: any) {
        console.error('Error during event media upload:', err);
        res.status(500).json({ error: err.message || 'Media upload failed' });
      }
    });

    bb.on('error', (err) => {
      console.error('Busboy upload stream error:', err);
      res.status(500).json({ error: 'Upload stream error' });
    });

    req.pipe(bb);
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 9. GET EVENT QUEUE STATUS & ESTIMATE (Authorized: Event Owner or ADMIN)
router.get('/:slug/queue', authMiddleware, async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  try {
    const event = await prisma.event.findUnique({
      where: { slug },
      select: { id: true, slug: true, title: true, organizerId: true, driveFolderId: true },
    });

    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    // Authorization check: Event owner or ADMIN
    if (event.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({
        error: 'Forbidden: You do not have permission to view this event queue.',
      });
    }

    const [
      pendingPhotos,
      pendingVideos,
      processingPhotos,
      processingVideos,
      doneCount,
      failedCount,
      driveUploaded,
      drivePending,
      driveUploading,
      driveFailed,
      driveNone,
      driveSkipped,
      drivePrunedAgg,
    ] = await Promise.all([
      prisma.media.count({ where: { eventId: event.id, aiStatus: 'PENDING', type: 'PHOTO' } }),
      prisma.media.count({ where: { eventId: event.id, aiStatus: 'PENDING', type: 'VIDEO' } }),
      prisma.media.count({ where: { eventId: event.id, aiStatus: 'PROCESSING', type: 'PHOTO' } }),
      prisma.media.count({ where: { eventId: event.id, aiStatus: 'PROCESSING', type: 'VIDEO' } }),
      prisma.media.count({ where: { eventId: event.id, aiStatus: 'DONE' } }),
      prisma.media.count({ where: { eventId: event.id, aiStatus: 'FAILED' } }),
      prisma.media.count({ where: { eventId: event.id, driveSyncStatus: 'UPLOADED' } }),
      prisma.media.count({ where: { eventId: event.id, driveSyncStatus: 'PENDING' } }),
      prisma.media.count({ where: { eventId: event.id, driveSyncStatus: 'UPLOADING' } }),
      prisma.media.count({ where: { eventId: event.id, driveSyncStatus: 'FAILED' } }),
      prisma.media.count({ where: { eventId: event.id, driveSyncStatus: 'NONE' } }),
      prisma.media.count({ where: { eventId: event.id, driveSyncStatus: 'SKIPPED' } }),
      prisma.media.aggregate({
        where: { eventId: event.id, originalPrunedAt: { not: null } },
        _sum: { originalSize: true },
        _count: { id: true },
      }),
    ]);

    const pendingCount = pendingPhotos + pendingVideos;
    const processingCount = processingPhotos + processingVideos;
    const totalCount = pendingCount + processingCount + doneCount + failedCount;

    // Measured throughput model: ~1.5 seconds per photo, ~12.0 seconds per video on single worker (concurrency = 1)
    const pendingTotalPhotos = pendingPhotos + processingPhotos;
    const pendingTotalVideos = pendingVideos + processingVideos;
    const estimatedWaitSeconds = Math.ceil(pendingTotalPhotos * 1.5 + pendingTotalVideos * 12.0);

    // Recent items in queue (up to 50)
    const items = await prisma.media.findMany({
      where: { eventId: event.id },
      orderBy: { createdAt: 'desc' },
      take: 50,
      select: {
        id: true,
        type: true,
        thumbnailUrl: true,
        previewUrl: true,
        originalName: true,
        originalSize: true,
        aiStatus: true,
        aiRetries: true,
        aiError: true,
        driveSyncStatus: true,
        driveUrl: true,
        driveDownloadUrl: true,
        driveSyncError: true,
        driveSyncedAt: true,
        originalPrunedAt: true,
        leaseExpiresAt: true,
        lockedBy: true,
        createdAt: true,
        processedAt: true,
      },
    });

    const driveCfg = getEffectiveGDriveConfig();
    const driveAuthMode = getGDriveAuthMode();

    res.json({
      success: true,
      eventId: event.id,
      eventSlug: event.slug,
      queue: {
        pending: pendingCount,
        processing: processingCount,
        done: doneCount,
        failed: failedCount,
        total: totalCount,
        searchable: doneCount,
        uploaded: totalCount,
      },
      drive: {
        configured: driveAuthMode !== 'unconfigured',
        enabled: driveCfg.enabled,
        authMode: driveAuthMode,
        connectedEmail: driveCfg.connectedEmail,
        rootFolderId: driveCfg.rootFolderId || null,
        eventDriveFolderId: event.driveFolderId || null,
        eventDriveFolderUrl: event.driveFolderId
          ? `https://drive.google.com/drive/folders/${event.driveFolderId}`
          : driveCfg.rootFolderId
          ? `https://drive.google.com/drive/folders/${driveCfg.rootFolderId}`
          : null,
        uploaded: driveUploaded,
        pending: drivePending,
        uploading: driveUploading,
        failed: driveFailed,
        none: driveNone,
        skipped: driveSkipped,
        prunedCount: drivePrunedAgg._count.id || 0,
        bytesFreed: Number(drivePrunedAgg._sum.originalSize || 0),
      },
      throughput: {
        avgPhotoSeconds: 1.5,
        avgVideoSeconds: 12.0,
        concurrency: 1,
      },
      estimate: {
        estimatedWaitSeconds,
        isEstimate: true,
        labelId:
          estimatedWaitSeconds === 0
            ? 'Tidak ada antrean tertunda'
            : `Perkiraan waktu tunggu: ~${estimatedWaitSeconds} detik (estimasi)`,
        labelEn:
          estimatedWaitSeconds === 0
            ? 'No pending queue'
            : `Estimated waiting time: ~${estimatedWaitSeconds} seconds (estimate)`,
      },
      items,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 10. RETRY FAILED MEDIA FOR EVENT (Authorized: Event Owner or ADMIN)
router.post('/:slug/retry-failed', authMiddleware, async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  try {
    const event = await prisma.event.findUnique({
      where: { slug },
      select: { id: true, slug: true, organizerId: true },
    });

    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    // Authorization check: Event owner or ADMIN
    if (event.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({
        error: 'Forbidden: You do not have permission to retry failed items for this event.',
      });
    }

    const result = await prisma.media.updateMany({
      where: {
        eventId: event.id,
        aiStatus: 'FAILED',
      },
      data: {
        aiStatus: 'PENDING',
        aiRetries: 0,
        aiError: null,
        leaseExpiresAt: null,
        lockedBy: null,
      },
    });

    res.json({
      success: true,
      eventId: event.id,
      eventSlug: event.slug,
      retriedCount: result.count,
      message: `Successfully requeued ${result.count} failed media item(s) for processing.`,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 11. CREATE EVENT INVITATION (Authorized: Organizer or ADMIN)
router.post('/:slug/invitations', authMiddleware, async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  const { email, role, expiresInDays } = req.body;

  if (!email || typeof email !== 'string' || !email.includes('@')) {
    return res.status(400).json({ error: 'A valid recipient email address is required.' });
  }

  try {
    const event = await prisma.event.findUnique({
      where: { slug },
      select: { id: true, slug: true, organizerId: true },
    });

    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    if (event.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({
        error: 'Forbidden: You do not have permission to invite members to this event.',
      });
    }

    const cleanEmail = email.trim().toLowerCase();
    const days = expiresInDays && Number(expiresInDays) > 0 ? Number(expiresInDays) : 7;
    const expiresAt = new Date();
    expiresAt.setDate(expiresAt.getDate() + days);

    const rawToken = crypto.randomBytes(32).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawToken).digest('hex');

    const invitation = await prisma.eventInvitation.create({
      data: {
        eventId: event.id,
        email: cleanEmail,
        role: role || 'MEMBER',
        tokenHash,
        status: 'PENDING',
        invitedByUserId: req.user!.userId,
        expiresAt,
      },
    });

    res.status(201).json({
      success: true,
      invitation: {
        id: invitation.id,
        email: invitation.email,
        role: invitation.role,
        status: invitation.status,
        expiresAt: invitation.expiresAt,
        createdAt: invitation.createdAt,
      },
      inviteToken: rawToken,
      inviteLink: `/events/${event.slug}?invite=${rawToken}`,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 12. LIST EVENT INVITATIONS (Authorized: Organizer or ADMIN)
router.get('/:slug/invitations', authMiddleware, async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  try {
    const event = await prisma.event.findUnique({
      where: { slug },
      select: { id: true, organizerId: true },
    });

    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    if (event.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({
        error: 'Forbidden: You do not have permission to view invitations for this event.',
      });
    }

    const invitations = await prisma.eventInvitation.findMany({
      where: { eventId: event.id },
      orderBy: { createdAt: 'desc' },
      select: {
        id: true,
        email: true,
        role: true,
        status: true,
        expiresAt: true,
        createdAt: true,
      },
    });

    const now = new Date();
    const items = invitations.map((inv) => ({
      ...inv,
      status: inv.status === 'PENDING' && inv.expiresAt < now ? 'EXPIRED' : inv.status,
    }));

    res.json({ success: true, count: items.length, invitations: items });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 13. REVOKE EVENT INVITATION (Authorized: Organizer or ADMIN)
router.delete('/:slug/invitations/:id', authMiddleware, async (req: AuthRequest, res: Response) => {
  const { slug, id } = req.params;
  try {
    const event = await prisma.event.findUnique({
      where: { slug },
      select: { id: true, organizerId: true },
    });

    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    if (event.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({
        error: 'Forbidden: You do not have permission to revoke invitations for this event.',
      });
    }

    await prisma.eventInvitation.updateMany({
      where: { id, eventId: event.id },
      data: { status: 'REVOKED' },
    });

    res.json({ success: true, message: 'Invitation revoked successfully.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 14. ACCEPT EVENT INVITATION (Authenticated Member with Verified Email Check)
router.post('/:slug/invitations/accept', authMiddleware, async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  const { token } = req.body;

  if (!token || typeof token !== 'string') {
    return res.status(400).json({ error: 'Invitation token is required.' });
  }

  try {
    const event = await prisma.event.findUnique({
      where: { slug },
      select: { id: true, slug: true, title: true, organizerId: true },
    });

    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    const tokenHash = crypto.createHash('sha256').update(token.trim()).digest('hex');

    const invitation = await prisma.eventInvitation.findUnique({
      where: { tokenHash },
    });

    if (!invitation || invitation.eventId !== event.id) {
      return res.status(404).json({ error: 'Invalid invitation token for this event.' });
    }

    if (invitation.status === 'REVOKED') {
      return res.status(403).json({ error: 'Forbidden: This invitation has been revoked by the organizer.' });
    }

    if (invitation.status === 'EXPIRED' || invitation.expiresAt < new Date()) {
      return res.status(403).json({ error: 'Forbidden: This invitation has expired.' });
    }

    // Recipient address verification: prevents forwarded invitation abuse!
    const callerEmail = req.user!.email.toLowerCase();
    if (invitation.email.toLowerCase() !== callerEmail) {
      return res.status(403).json({
        error: `Forbidden: This invitation was issued for ${invitation.email}. You are signed in as ${callerEmail}. Forwarded invites cannot be claimed by another account.`,
      });
    }

    // Check if user is already a member
    const existingMember = await prisma.eventMember.findUnique({
      where: {
        eventId_userId: {
          eventId: event.id,
          userId: req.user!.userId,
        },
      },
    });

    if (existingMember) {
      return res.json({
        success: true,
        alreadyMember: true,
        message: 'You are already a member of this event.',
        member: existingMember,
      });
    }

    // Atomically create membership and mark invitation as ACCEPTED
    const [member] = await prisma.$transaction([
      prisma.eventMember.create({
        data: {
          eventId: event.id,
          userId: req.user!.userId,
          role: invitation.role || 'MEMBER',
          invitationId: invitation.id,
        },
        include: {
          user: { select: { id: true, name: true, email: true, avatarUrl: true } },
        },
      }),
      prisma.eventInvitation.update({
        where: { id: invitation.id },
        data: { status: 'ACCEPTED' },
      }),
    ]);

    res.status(201).json({
      success: true,
      message: 'Invitation accepted! You now have full access to this private event.',
      member,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 15. LIST EVENT MEMBERS (Authorized: Organizer, ADMIN, or Members)
router.get('/:slug/members', authMiddleware, async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  try {
    const event = await prisma.event.findUnique({
      where: { slug },
      select: { id: true, isPublic: true, accessMode: true, accessKey: true, organizerId: true },
    });

    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    const access = await checkEventAccess(event as any, req.user);
    if (!access.allowed) {
      return res.status(403).json({ error: 'Forbidden: You do not have access to view this event members list.' });
    }

    const members = await prisma.eventMember.findMany({
      where: { eventId: event.id },
      orderBy: { createdAt: 'desc' },
      include: {
        user: { select: { id: true, name: true, email: true, avatarUrl: true } },
      },
    });

    res.json({ success: true, count: members.length, members });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 16. REMOVE EVENT MEMBER (Authorized: Organizer or ADMIN)
router.delete('/:slug/members/:userId', authMiddleware, async (req: AuthRequest, res: Response) => {
  const { slug, userId } = req.params;
  try {
    const event = await prisma.event.findUnique({
      where: { slug },
      select: { id: true, organizerId: true },
    });

    if (!event) {
      return res.status(404).json({ error: 'Event not found.' });
    }

    if (event.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({
        error: 'Forbidden: You do not have permission to remove members from this event.',
      });
    }

    const deleted = await prisma.eventMember.deleteMany({
      where: { eventId: event.id, userId },
    });

    if (deleted.count === 0) {
      return res.status(404).json({ error: 'Member not found in this event.' });
    }

    res.json({ success: true, message: 'Member removed from event successfully.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
