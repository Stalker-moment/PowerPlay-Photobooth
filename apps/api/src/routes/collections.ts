import { Router, Request, Response } from 'express';
import { prisma } from '../prisma.js';
import { authMiddleware, optionalAuth, requireRole, AuthRequest } from '../middleware/auth.js';

const router = Router();

function slugify(text: string): string {
  return text
    .toLowerCase()
    .replace(/[^\w\s-]/g, '')
    .replace(/[\s_-]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

const PUBLIC_ORGANIZER_SELECT = {
  id: true,
  name: true,
  avatarUrl: true,
};

// 1. GET ALL COLLECTIONS (Sanitized: never expose organizer email publicly)
router.get('/', async (req: Request, res: Response) => {
  try {
    const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
    const hasPaginationParam = req.query.page !== undefined || req.query.limit !== undefined;
    const limit = hasPaginationParam
      ? Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 12))
      : undefined;

    const search = typeof req.query.search === 'string' ? req.query.search.trim() : undefined;
    const whereClause: any = {};
    if (search) {
      whereClause.OR = [
        { title: { contains: search, mode: 'insensitive' } },
        { description: { contains: search, mode: 'insensitive' } },
      ];
    }

    const [total, collections] = await Promise.all([
      prisma.collection.count({ where: whereClause }),
      prisma.collection.findMany({
        where: whereClause,
        include: {
          organizer: { select: PUBLIC_ORGANIZER_SELECT },
          events: {
            where: { isPublic: true },
            select: {
              id: true,
              slug: true,
              title: true,
              coverUrl: true,
              date: true,
              location: true,
              _count: { select: { media: true } },
            },
          },
        },
        orderBy: { createdAt: 'desc' },
        ...(limit ? { skip: (page - 1) * limit, take: limit } : {}),
      }),
    ]);

    const effectiveLimit = limit || total;
    const totalPages = effectiveLimit > 0 ? Math.ceil(total / effectiveLimit) : 1;

    res.json({
      success: true,
      count: collections.length,
      total,
      page,
      limit: effectiveLimit,
      totalPages,
      hasMore: page < totalPages,
      items: collections.map((col) => ({
        ...col,
        eventsCount: col.events.length,
        totalMediaCount: col.events.reduce((acc, ev) => acc + (ev._count?.media || 0), 0),
      })),
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 2. GET COLLECTION BY SLUG
router.get('/:slug', optionalAuth, async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  try {
    const collection = await prisma.collection.findUnique({
      where: { slug },
      include: {
        organizer: { select: PUBLIC_ORGANIZER_SELECT },
        events: {
          include: {
            organizer: { select: PUBLIC_ORGANIZER_SELECT },
            _count: { select: { media: true } },
          },
          orderBy: { date: 'desc' },
        },
      },
    });

    if (!collection) {
      return res.status(404).json({ error: 'Collection not found' });
    }

    const isOwner = req.user && req.user.userId === collection.organizerId;
    const isAdmin = req.user && req.user.role === 'ADMIN';

    // Filter events: only show public events to non-owners/guests
    const filteredEvents = collection.events.filter((ev) => ev.isPublic || isOwner || isAdmin);
    const totalMedia = filteredEvents.reduce((acc, ev) => acc + (ev._count?.media || 0), 0);

    const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
    const hasPaginationParam = req.query.page !== undefined || req.query.limit !== undefined;
    const limit = hasPaginationParam
      ? Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 12))
      : undefined;

    const pagedEvents = limit
      ? filteredEvents.slice((page - 1) * limit, page * limit)
      : filteredEvents;

    res.json({
      success: true,
      collection: {
        ...collection,
        eventsCount: filteredEvents.length,
        totalMediaCount: totalMedia,
        pagination: limit
          ? {
              total: filteredEvents.length,
              page,
              limit,
              totalPages: Math.ceil(filteredEvents.length / limit),
              hasMore: page * limit < filteredEvents.length,
            }
          : undefined,
        events: pagedEvents.map((e) => ({
          ...e,
          mediaCount: e._count.media,
        })),
      },
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 2b. GET ALL MEDIA IN COLLECTION (Paginated across events)
router.get('/:slug/media', optionalAuth, async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  try {
    const collection = await prisma.collection.findUnique({
      where: { slug },
      include: {
        events: {
          select: { id: true, isPublic: true, accessMode: true, organizerId: true },
        },
      },
    });

    if (!collection) {
      return res.status(404).json({ error: 'Collection not found' });
    }

    const isOwner = req.user && req.user.userId === collection.organizerId;
    const isAdmin = req.user && req.user.role === 'ADMIN';

    // Allow media from public events, or events owned by caller/admin
    const accessibleEventIds = collection.events
      .filter((ev) => ev.isPublic || ev.organizerId === req.user?.userId || isAdmin)
      .map((ev) => ev.id);

    if (accessibleEventIds.length === 0) {
      return res.json({
        success: true,
        count: 0,
        total: 0,
        page: 1,
        limit: 24,
        totalPages: 0,
        hasMore: false,
        items: [],
      });
    }

    const page = Math.max(1, parseInt(req.query.page as string, 10) || 1);
    const limit = Math.min(100, Math.max(1, parseInt(req.query.limit as string, 10) || 24));
    const type = req.query.type as string | undefined;

    const whereClause: any = {
      eventId: { in: accessibleEventIds },
    };
    if (type === 'PHOTO' || type === 'VIDEO') {
      whereClause.type = type;
    }

    const [total, mediaItems] = await Promise.all([
      prisma.media.count({ where: whereClause }),
      prisma.media.findMany({
        where: whereClause,
        orderBy: { createdAt: 'desc' },
        skip: (page - 1) * limit,
        take: limit,
      }),
    ]);

    const totalPages = Math.ceil(total / limit);

    res.json({
      success: true,
      count: mediaItems.length,
      total,
      page,
      limit,
      totalPages,
      hasMore: page < totalPages,
      items: mediaItems,
    });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 3. CREATE COLLECTION (Requires ORGANIZER or ADMIN & derives identity from session)
router.post('/', authMiddleware, requireRole(['ORGANIZER', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const { title, description, coverUrl } = req.body;

    if (!title || typeof title !== 'string' || !title.trim()) {
      return res.status(400).json({ error: 'Collection title is required.' });
    }

    // Derive identity from verified session
    const finalOrgId =
      req.user!.role === 'ADMIN' && req.body.organizerId ? req.body.organizerId : req.user!.userId;

    let baseSlug = slugify(title);
    if (!baseSlug) baseSlug = `collection-${Date.now()}`;
    let uniqueSlug = baseSlug;
    let counter = 1;
    while (await prisma.collection.findUnique({ where: { slug: uniqueSlug } })) {
      uniqueSlug = `${baseSlug}-${counter++}`;
    }

    const collection = await prisma.collection.create({
      data: {
        slug: uniqueSlug,
        title: title.trim(),
        description: description ? description.trim() : null,
        coverUrl: coverUrl || null,
        organizerId: finalOrgId,
      },
      include: {
        organizer: { select: PUBLIC_ORGANIZER_SELECT },
      },
    });

    res.status(201).json({ success: true, collection });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 4. UPDATE COLLECTION (Only Collection Owner or ADMIN)
router.put('/:slug', authMiddleware, requireRole(['ORGANIZER', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  try {
    const collection = await prisma.collection.findUnique({ where: { slug } });
    if (!collection) {
      return res.status(404).json({ error: 'Collection not found.' });
    }

    // Ownership check
    if (collection.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({
        error: 'Forbidden: You cannot modify a collection owned by another organizer.',
      });
    }

    const { title, description, coverUrl } = req.body;

    const updated = await prisma.collection.update({
      where: { id: collection.id },
      data: {
        title: title ? title.trim() : undefined,
        description: description !== undefined ? (description ? description.trim() : null) : undefined,
        coverUrl: coverUrl !== undefined ? coverUrl : undefined,
      },
      include: {
        organizer: { select: PUBLIC_ORGANIZER_SELECT },
      },
    });

    res.json({ success: true, collection: updated });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

// 5. DELETE COLLECTION (Only Collection Owner or ADMIN)
router.delete('/:slug', authMiddleware, requireRole(['ORGANIZER', 'ADMIN']), async (req: AuthRequest, res: Response) => {
  const { slug } = req.params;
  try {
    const collection = await prisma.collection.findUnique({ where: { slug } });
    if (!collection) {
      return res.status(404).json({ error: 'Collection not found.' });
    }

    // Ownership check
    if (collection.organizerId !== req.user!.userId && req.user!.role !== 'ADMIN') {
      return res.status(403).json({
        error: 'Forbidden: You cannot delete a collection owned by another organizer.',
      });
    }

    await prisma.collection.delete({ where: { id: collection.id } });
    res.json({ success: true, message: 'Collection successfully deleted.' });
  } catch (err: any) {
    res.status(500).json({ error: err.message });
  }
});

export default router;
