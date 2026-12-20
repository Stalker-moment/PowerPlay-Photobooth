import { Router, Request, Response } from 'express';
import { prisma } from '../prisma.js';
import { authMiddleware, optionalAuth, requireRole, AuthRequest } from '../middleware/auth.js';

const router = Router();

export const ALLOWED_GALLERY_ACTIONS = [
  'GALLERY_VIEW',
  'MEDIA_VIEW',
  'MEDIA_DOWNLOAD',
  'MEDIA_ZIP_DOWNLOAD',
  'MEDIA_ZOOM',
  'MEDIA_VIDEO_PLAY',
  'MEDIA_FAVORITE',
  'MEDIA_COPY_LINK',
  'MEDIA_SHARE',
  'MEDIA_OPEN_DRIVE',
  'MEDIA_INFO_OPEN',
  'FOLDER_OPEN',
  'SEARCH_QUERY',
  'FACE_SEARCH',
  'BOOTH_CLAIM_UNLOCK',
  'BOOTH_STUDIO_EDIT',
  'MEDIA_EMAIL_SEND',
] as const;

export type GalleryActivityAction = (typeof ALLOWED_GALLERY_ACTIONS)[number];

const ALLOWED_ACTION_SET = new Set<string>(ALLOWED_GALLERY_ACTIONS);
const eventSlugCache = new Map<string, { id: string; expiresAt: number }>();

function getRealClientIp(req: Request): string {
  const cfIp = String(req.headers['cf-connecting-ip'] || '').trim();
  if (cfIp) return cfIp.slice(0, 64);
  const trueClientIp = String(req.headers['true-client-ip'] || '').trim();
  if (trueClientIp) return trueClientIp.slice(0, 64);
  const xff = String(req.headers['x-forwarded-for'] || '').split(',')[0].trim();
  if (xff) return xff.slice(0, 64);
  const realIp = String(req.headers['x-real-ip'] || '').trim();
  if (realIp) return realIp.slice(0, 64);
  const fallback = String(req.ip || req.socket?.remoteAddress || 'unknown')
    .replace(/^::ffff:/, '')
    .trim();
  return (fallback || 'unknown').slice(0, 64);
}

function parseUserAgent(uaRaw: string | undefined): {
  deviceType: string;
  browser: string;
  os: string;
} {
  const ua = (uaRaw || '').trim();
  if (!ua) return { deviceType: 'DESKTOP', browser: 'Unknown', os: 'Unknown' };
  const lower = ua.toLowerCase();

  let deviceType = 'DESKTOP';
  if (/bot|crawler|spider|headless|curl|wget|python-requests/i.test(lower)) {
    deviceType = 'BOT';
  } else if (/ipad|tablet|playbook|silk|(android(?!.*mobile))/i.test(lower)) {
    deviceType = 'TABLET';
  } else if (/mobile|iphone|ipod|android.*mobile|blackberry|opera mini|iemobile/i.test(lower)) {
    deviceType = 'MOBILE';
  }

  let browser = 'Other';
  if (/edg\//i.test(ua)) browser = 'Edge';
  else if (/samsungbrowser/i.test(ua)) browser = 'Samsung Internet';
  else if (/opr\/|opera/i.test(ua)) browser = 'Opera';
  else if (/firefox|fxios/i.test(ua)) browser = 'Firefox';
  else if (/chrome|crios/i.test(ua)) browser = 'Chrome';
  else if (/safari/i.test(ua)) browser = 'Safari';

  let os = 'Other';
  if (/iphone|ipad|ipod/i.test(ua)) os = 'iOS';
  else if (/android/i.test(ua)) os = 'Android';
  else if (/windows/i.test(ua)) os = 'Windows';
  else if (/mac os x|macintosh/i.test(ua)) os = 'macOS';
  else if (/linux/i.test(ua)) os = 'Linux';

  return { deviceType, browser, os };
}

function sanitizeClientEventId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned.length >= 6 ? cleaned : null;
}

function sanitizeVisitorId(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const cleaned = raw.trim().replace(/[^a-zA-Z0-9_-]/g, '').slice(0, 64);
  return cleaned.length >= 6 ? cleaned : null;
}

function sanitizeMetadata(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  const out: Record<string, unknown> = {};
  let keys = 0;
  for (const [k, v] of Object.entries(raw as Record<string, unknown>)) {
    if (keys >= 12) break;
    const cleanKey = k.replace(/[^a-zA-Z0-9_.-]/g, '').slice(0, 40);
    if (!cleanKey) continue;
    if (typeof v === 'string') {
      out[cleanKey] = v.slice(0, 200);
      keys++;
    } else if (typeof v === 'number' && Number.isFinite(v)) {
      out[cleanKey] = v;
      keys++;
    } else if (typeof v === 'boolean') {
      out[cleanKey] = v;
      keys++;
    } else if (Array.isArray(v)) {
      out[cleanKey] = v.slice(0, 20).map((item) =>
        typeof item === 'number' || typeof item === 'boolean'
          ? item
          : String(item ?? '').slice(0, 60)
      );
      keys++;
    }
  }
  return keys > 0 ? out : null;
}

function parseSafeOccurredAt(raw: unknown): Date {
  if (typeof raw === 'string' || typeof raw === 'number') {
    const d = new Date(raw);
    if (!Number.isNaN(d.getTime())) {
      const now = Date.now();
      const maxPast = now - 30 * 24 * 60 * 60 * 1000;
      const maxFuture = now + 5 * 60 * 1000;
      if (d.getTime() >= maxPast && d.getTime() <= maxFuture) {
        return d;
      }
    }
  }
  return new Date();
}

async function resolveEventId(eventId?: unknown, eventSlug?: unknown): Promise<string | null> {
  if (typeof eventId === 'string' && eventId.trim()) {
    return eventId.trim();
  }
  if (typeof eventSlug === 'string' && eventSlug.trim()) {
    const slug = eventSlug.trim();
    const cached = eventSlugCache.get(slug);
    if (cached && cached.expiresAt > Date.now()) {
      return cached.id;
    }
    const ev = await prisma.event.findUnique({
      where: { slug },
      select: { id: true },
    });
    if (ev) {
      eventSlugCache.set(slug, { id: ev.id, expiresAt: Date.now() + 5 * 60 * 1000 });
      return ev.id;
    }
  }
  return null;
}

// 1. Track single gallery/media view or interaction (Authenticated OR Anonymous by IP)
router.post('/track', optionalAuth, async (req: AuthRequest, res: Response) => {
  try {
    const rawAction = String(req.body?.action || '').trim().toUpperCase();
    if (!ALLOWED_ACTION_SET.has(rawAction)) {
      return res.status(400).json({ error: 'Invalid gallery analytics action.' });
    }

    const clientEventId = sanitizeClientEventId(req.body?.clientEventId);
    const visitorId = sanitizeVisitorId(req.body?.visitorId);
    let eventId = await resolveEventId(req.body?.eventId, req.body?.eventSlug);
    const rawMediaId = req.body?.mediaId !== undefined && req.body?.mediaId !== null
      ? parseInt(String(req.body.mediaId), 10)
      : null;
    let mediaId = rawMediaId && Number.isInteger(rawMediaId) && rawMediaId > 0 ? rawMediaId : null;

    // Validate mediaId exists before inserting so FK never errors on stale IDs
    if (mediaId !== null) {
      const exists = await prisma.media.findUnique({ where: { id: mediaId }, select: { id: true, eventId: true } });
      if (!exists) {
        mediaId = null;
      } else if (!eventId && exists.eventId) {
        eventId = exists.eventId;
      }
    }

    const ipAddress = getRealClientIp(req);
    const userAgent = String(req.headers['user-agent'] || '').slice(0, 350) || null;
    const ua = parseUserAgent(userAgent || undefined);
    const metadata = sanitizeMetadata(req.body?.metadata);
    const occurredAt = parseSafeOccurredAt(req.body?.occurredAt);
    const userId = req.user?.userId || null;

    if (clientEventId) {
      const existing = await prisma.galleryActivityLog.findUnique({
        where: { clientEventId },
        select: { id: true, userId: true },
      });
      if (existing) {
        if (!existing.userId && userId) {
          await prisma.galleryActivityLog.update({
            where: { id: existing.id },
            data: { userId, flushedFromGuest: true },
          });
        }
        return res.status(200).json({ success: true, id: existing.id, deduplicated: true });
      }
    }

    const created = await prisma.galleryActivityLog.create({
      data: {
        clientEventId,
        eventId,
        mediaId,
        userId,
        visitorId,
        ipAddress,
        userAgent,
        deviceType: ua.deviceType,
        browser: ua.browser,
        os: ua.os,
        action: rawAction,
        metadata: (metadata as any) ?? undefined,
        flushedFromGuest: false,
        occurredAt,
      },
      select: { id: true },
    });

    return res.status(201).json({ success: true, id: created.id });
  } catch (err: any) {
    // Gracefully handle unique clientEventId race
    if (err?.code === 'P2002') {
      return res.status(200).json({ success: true, deduplicated: true });
    }
    console.error('[Gallery Analytics] Track error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to record gallery activity.' });
  }
});

// 2. Flush buffered pre-login localStorage events once user logs in (Deduplicates & stitches IP/visitor history!)
router.post('/flush', authMiddleware, async (req: AuthRequest, res: Response) => {
  try {
    const userId = req.user!.userId;
    const visitorId = sanitizeVisitorId(req.body?.visitorId);
    const rawEvents = Array.isArray(req.body?.events) ? req.body.events.slice(0, 200) : [];
    const ipAddress = getRealClientIp(req);
    const userAgent = String(req.headers['user-agent'] || '').slice(0, 350) || null;
    const ua = parseUserAgent(userAgent || undefined);

    let updatedExistingCount = 0;
    let insertedCount = 0;

    // Pre-fetch valid media IDs referenced in this batch
    const candidateMediaIds = Array.from(
      new Set(
        rawEvents
          .map((e: any) => parseInt(String(e?.mediaId || ''), 10))
          .filter((n: number) => Number.isInteger(n) && n > 0)
      )
    ) as number[];
    const validMediaMap = new Map<number, string | null>();
    if (candidateMediaIds.length > 0) {
      const mediaRows = await prisma.media.findMany({
        where: { id: { in: candidateMediaIds } },
        select: { id: true, eventId: true },
      });
      for (const m of mediaRows) validMediaMap.set(m.id, m.eventId);
    }

    for (const item of rawEvents) {
      const action = String(item?.action || '').trim().toUpperCase();
      if (!ALLOWED_ACTION_SET.has(action)) continue;

      const clientEventId = sanitizeClientEventId(item?.clientEventId);
      const rawMid = item?.mediaId !== undefined && item?.mediaId !== null ? parseInt(String(item.mediaId), 10) : null;
      const mediaId = rawMid && validMediaMap.has(rawMid) ? rawMid : null;
      const eventId =
        (await resolveEventId(item?.eventId, item?.eventSlug)) ||
        (mediaId ? validMediaMap.get(mediaId) || null : null);
      const metadata = sanitizeMetadata(item?.metadata);
      const occurredAt = parseSafeOccurredAt(item?.occurredAt);

      if (clientEventId) {
        const existing = await prisma.galleryActivityLog.findUnique({
          where: { clientEventId },
          select: { id: true, userId: true },
        });
        if (existing) {
          if (!existing.userId) {
            await prisma.galleryActivityLog.update({
              where: { id: existing.id },
              data: { userId, flushedFromGuest: true },
            });
            updatedExistingCount += 1;
          }
          continue;
        }
      }

      try {
        await prisma.galleryActivityLog.create({
          data: {
            clientEventId,
            eventId,
            mediaId,
            userId,
            visitorId,
            ipAddress,
            userAgent,
            deviceType: ua.deviceType,
            browser: ua.browser,
            os: ua.os,
            action,
            metadata: (metadata as any) ?? undefined,
            flushedFromGuest: true,
            occurredAt,
          },
        });
        insertedCount += 1;
      } catch (innerErr: any) {
        if (innerErr?.code !== 'P2002') {
          console.warn('[Gallery Analytics] Flush single item skipped:', innerErr?.message);
        }
      }
    }

    // Also retroactively associate any recent guest rows from the same browser visitorId (last 7 days)
    let stitchedCount = 0;
    if (visitorId) {
      const sevenDaysAgo = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
      const stitchRes = await prisma.galleryActivityLog.updateMany({
        where: {
          visitorId,
          userId: null,
          occurredAt: { gte: sevenDaysAgo },
        },
        data: {
          userId,
          flushedFromGuest: true,
        },
      });
      stitchedCount = stitchRes.count;
    }

    return res.json({
      success: true,
      processedCount: rawEvents.length,
      updatedExistingCount,
      insertedCount,
      stitchedCount,
    });
  } catch (err: any) {
    console.error('[Gallery Analytics] Flush error:', err?.message || err);
    return res.status(500).json({ error: 'Failed to flush pending gallery analytics.' });
  }
});

function isPhotoboothLog(log: {
  action: string;
  metadata?: unknown;
  media?: { isBoothMedia?: boolean | null; originalName?: string | null } | null;
}): boolean {
  if (log.media?.isBoothMedia) return true;
  if (log.action === 'BOOTH_CLAIM_UNLOCK' || log.action === 'BOOTH_STUDIO_EDIT' || log.action === 'MEDIA_EMAIL_SEND') {
    return true;
  }
  const meta = (log.metadata && typeof log.metadata === 'object' ? log.metadata : {}) as Record<string, any>;
  const ch = String(meta.channel || '').toLowerCase();
  if (ch === 'photobooth' || ch === 'photobooth_tab' || ch === 'public_photobooth_tab' || ch === 'qr_claim') return true;
  const src = String(meta.source || '').toLowerCase();
  if (src.includes('photobooth') || src.startsWith('qr_claim')) return true;
  return false;
}

function extractBoothSessionInfo(log: {
  metadata?: unknown;
  media?: { originalName?: string | null } | null;
}): { sessionKey: string; shortCode: string; style: string; layout: string; channel: string } | null {
  const meta = (log.metadata && typeof log.metadata === 'object' ? log.metadata : {}) as Record<string, any>;
  const rawKey = String(meta.sessionKey || meta.sessionId || '').trim();
  const src = String(meta.source || meta.channel || '').toLowerCase();
  const channel = src.includes('qr_claim') ? 'qr_claim' : 'photobooth_tab';

  if (rawKey) {
    const cleanShort = rawKey.replace(/[^a-zA-Z0-9]/g, '').slice(-6).toUpperCase() || 'BOOTH';
    return {
      sessionKey: rawKey,
      shortCode: String(meta.shortCode || `PP-${cleanShort}`),
      style: String(meta.style || 'signature'),
      layout: String(meta.layout || ''),
      channel,
    };
  }

  const orig = String(log.media?.originalName || '');
  const match = /CAM_\d{8}_\d{4}_([a-z0-9-]+)_([a-z0-9]+)_/i.exec(orig);
  if (match) {
    const shortRaw = match[2].toUpperCase();
    return {
      sessionKey: `code:PP-${shortRaw}`,
      shortCode: `PP-${shortRaw}`,
      style: match[1],
      layout: '',
      channel,
    };
  }
  return null;
}

// 3. Comprehensive Admin Gallery Analytics Report (Per-Account, Per-IP, Per-Photo, Photobooth, Action Breakdown, Live Timeline)
router.get('/admin/report', authMiddleware, requireRole(['ADMIN']), async (req: AuthRequest, res: Response) => {
  try {
    const rawEventSlug = typeof req.query.eventSlug === 'string' ? req.query.eventSlug.trim() : '';
    const rangeParam = String(req.query.range || '30d').toLowerCase();
    const actionFilter = typeof req.query.action === 'string' ? req.query.action.trim().toUpperCase() : '';
    const rawScope = String(req.query.scope || 'all').toLowerCase();
    const scopeParam = rawScope === 'photobooth' || rawScope === 'gallery' ? rawScope : 'all';

    let sinceDate: Date | null = null;
    if (rangeParam === '24h') sinceDate = new Date(Date.now() - 24 * 60 * 60 * 1000);
    else if (rangeParam === '7d') sinceDate = new Date(Date.now() - 7 * 24 * 60 * 60 * 1000);
    else if (rangeParam === '30d') sinceDate = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
    else sinceDate = null; // 'all'

    // Events selector list
    const eventsRows = await prisma.$queryRawUnsafe<
      Array<{ id: string; slug: string; title: string; totalActivities: number; mediaViews: number }>
    >(`
      SELECT
        e.id,
        e.slug,
        e.title,
        COUNT(gal.id)::int AS "totalActivities",
        COUNT(gal.id) FILTER (WHERE gal.action IN ('GALLERY_VIEW', 'MEDIA_VIEW'))::int AS "mediaViews"
      FROM events e
      LEFT JOIN gallery_activity_logs gal ON gal.event_id = e.id
      GROUP BY e.id, e.slug, e.title
      ORDER BY e.created_at DESC
    `);

    const targetEvent = rawEventSlug ? eventsRows.find((e) => e.slug === rawEventSlug) : null;

    const whereClause: any = {};
    if (targetEvent) whereClause.eventId = targetEvent.id;
    if (sinceDate) whereClause.occurredAt = { gte: sinceDate };
    if (actionFilter && ALLOWED_ACTION_SET.has(actionFilter)) {
      whereClause.action = actionFilter;
    }

    // Fetch up to 15,000 newest logs matching filter (fast indexed query; covers full event traffic)
    const rawLogs = await prisma.galleryActivityLog.findMany({
      where: whereClause,
      orderBy: { occurredAt: 'desc' },
      take: 15000,
      include: {
        user: {
          select: {
            id: true,
            name: true,
            email: true,
            phoneNumber: true,
            avatarUrl: true,
            role: true,
            powerplayParticipant: {
              select: {
                nim: true,
                division: true,
                lanyardStatus: true,
              },
            },
          },
        },
        media: {
          select: {
            id: true,
            type: true,
            thumbnailUrl: true,
            originalName: true,
            isBoothMedia: true,
          },
        },
        event: {
          select: {
            id: true,
            slug: true,
            title: true,
          },
        },
      },
    });

    const logs =
      scopeParam === 'photobooth'
        ? rawLogs.filter((l) => isPhotoboothLog(l))
        : scopeParam === 'gallery'
        ? rawLogs.filter((l) => !isPhotoboothLog(l))
        : rawLogs;

    // Aggregate counters & detailed breakdowns
    const uniqueAccounts = new Set<string>();
    const uniqueIps = new Set<string>();
    const guestOnlyIps = new Set<string>();
    const actionCounts = new Map<string, number>();
    const deviceCounts: Record<string, number> = { MOBILE: 0, TABLET: 0, DESKTOP: 0, OTHER: 0 };
    const browserCounts = new Map<string, number>();
    const dailyMap = new Map<
      string,
      {
        date: string;
        galleryViews: number;
        mediaViews: number;
        downloads: number;
        zooms: number;
        videoPlays: number;
        totalInteractions: number;
        ips: Set<string>;
        users: Set<string>;
      }
    >();

    // Per-Account aggregation
    type ViewerMediaEntry = {
      mediaId: number;
      originalName: string | null;
      type: string;
      thumbnailUrl: string;
      eventSlug: string | null;
      viewCount: number;
      downloadCount: number;
      zoomCount: number;
      videoPlayCount: number;
      favoriteCount: number;
      shareCount: number;
      lastSeenAt: string;
    };

    type AccountViewerAgg = {
      userId: string;
      name: string;
      email: string;
      phoneNumber: string | null;
      avatarUrl: string | null;
      role: string;
      nim: string | null;
      division: string | null;
      lanyardStatus: string | null;
      ips: Set<string>;
      lastIp: string;
      deviceSummary: string;
      galleryViews: number;
      mediaViews: number;
      downloads: number;
      zipDownloads: number;
      zooms: number;
      videoPlays: number;
      favorites: number;
      shares: number;
      driveOpens: number;
      infoOpens: number;
      folderOpens: number;
      searches: number;
      studioEdits: number;
      boothUnlocks: number;
      totalInteractions: number;
      flushedEventsCount: number;
      firstSeenAt: string;
      lastSeenAt: string;
      mediaMap: Map<number, ViewerMediaEntry>;
    };

    type GuestIpViewerAgg = {
      ipAddress: string;
      visitorIds: Set<string>;
      deviceType: string;
      browser: string;
      os: string;
      galleryViews: number;
      mediaViews: number;
      downloads: number;
      zipDownloads: number;
      zooms: number;
      videoPlays: number;
      favorites: number;
      shares: number;
      driveOpens: number;
      infoOpens: number;
      folderOpens: number;
      searches: number;
      studioEdits: number;
      boothUnlocks: number;
      totalInteractions: number;
      firstSeenAt: string;
      lastSeenAt: string;
      mediaMap: Map<number, ViewerMediaEntry>;
    };

    type MediaViewerEntry = {
      key: string;
      kind: 'USER' | 'GUEST_IP';
      userId: string | null;
      name: string;
      email: string | null;
      nim: string | null;
      division: string | null;
      avatarUrl: string | null;
      ipAddress: string;
      deviceSummary: string;
      viewCount: number;
      downloadCount: number;
      zoomCount: number;
      videoPlayCount: number;
      shareCount: number;
      flushedFromGuest: boolean;
      lastSeenAt: string;
    };

    type MediaAgg = {
      mediaId: number;
      originalName: string | null;
      type: string;
      isBoothMedia: boolean;
      thumbnailUrl: string;
      eventSlug: string | null;
      eventTitle: string | null;
      views: number;
      downloads: number;
      zooms: number;
      videoPlays: number;
      favorites: number;
      shares: number;
      driveOpens: number;
      infoOpens: number;
      totalInteractions: number;
      uniqueUsers: Set<string>;
      uniqueIps: Set<string>;
      viewersMap: Map<string, MediaViewerEntry>;
    };

    type BoothViewerEntry = {
      key: string;
      kind: 'USER' | 'GUEST_IP';
      userId: string | null;
      name: string;
      email: string | null;
      nim: string | null;
      division: string | null;
      ipAddress: string;
      deviceSummary: string;
      viewCount: number;
      unlockCount: number;
      downloadCount: number;
      videoPlayCount: number;
      editCount: number;
      shareCount: number;
      flushedFromGuest: boolean;
      lastSeenAt: string;
    };

    type BoothSessionAgg = {
      sessionKey: string;
      shortCode: string;
      style: string;
      layout: string;
      eventSlug: string | null;
      eventTitle: string | null;
      channels: Set<string>;
      views: number;
      qrUnlocks: number;
      downloads: number;
      zipDownloads: number;
      videoPlays: number;
      studioEdits: number;
      sharesAndLinks: number;
      totalInteractions: number;
      uniqueUsers: Set<string>;
      uniqueIps: Set<string>;
      firstSeenAt: string;
      lastSeenAt: string;
      viewersMap: Map<string, BoothViewerEntry>;
    };

    const accountMap = new Map<string, AccountViewerAgg>();
    const guestIpMap = new Map<string, GuestIpViewerAgg>();
    const mediaMap = new Map<number, MediaAgg>();
    const boothSessionMap = new Map<string, BoothSessionAgg>();

    let totalGalleryViews = 0;
    let totalMediaViews = 0;
    let totalDownloads = 0;
    let totalZooms = 0;
    let totalVideoPlays = 0;
    let totalFavorites = 0;
    let totalSharesAndLinks = 0;
    let totalInfoOpens = 0;
    let totalFolderAndSearches = 0;
    let totalBoothStudioEdits = 0;
    let totalBoothUnlocks = 0;
    let flushedFromGuestCount = 0;

    const applyActionToBucket = (bucket: any, action: string) => {
      bucket.totalInteractions += 1;
      if (action === 'GALLERY_VIEW') bucket.galleryViews += 1;
      else if (action === 'MEDIA_VIEW') bucket.mediaViews += 1;
      else if (action === 'MEDIA_DOWNLOAD') bucket.downloads += 1;
      else if (action === 'MEDIA_ZIP_DOWNLOAD') bucket.zipDownloads += 1;
      else if (action === 'MEDIA_ZOOM') bucket.zooms += 1;
      else if (action === 'MEDIA_VIDEO_PLAY') bucket.videoPlays += 1;
      else if (action === 'MEDIA_FAVORITE') bucket.favorites += 1;
      else if (action === 'MEDIA_SHARE' || action === 'MEDIA_COPY_LINK' || action === 'MEDIA_EMAIL_SEND') bucket.shares += 1;
      else if (action === 'MEDIA_OPEN_DRIVE') bucket.driveOpens += 1;
      else if (action === 'MEDIA_INFO_OPEN') bucket.infoOpens += 1;
      else if (action === 'FOLDER_OPEN') bucket.folderOpens += 1;
      else if (action === 'SEARCH_QUERY' || action === 'FACE_SEARCH') bucket.searches += 1;
      else if (action === 'BOOTH_STUDIO_EDIT') bucket.studioEdits += 1;
      else if (action === 'BOOTH_CLAIM_UNLOCK') bucket.boothUnlocks += 1;
    };

    const updateViewerMediaMap = (
      map: Map<number, ViewerMediaEntry>,
      log: (typeof logs)[number],
      isoTime: string
    ) => {
      if (!log.media) return;
      let entry = map.get(log.media.id);
      if (!entry) {
        entry = {
          mediaId: log.media.id,
          originalName: log.media.originalName,
          type: log.media.type,
          thumbnailUrl: log.media.thumbnailUrl,
          eventSlug: log.event?.slug || null,
          viewCount: 0,
          downloadCount: 0,
          zoomCount: 0,
          videoPlayCount: 0,
          favoriteCount: 0,
          shareCount: 0,
          lastSeenAt: isoTime,
        };
        map.set(log.media.id, entry);
      }
      if (log.action === 'MEDIA_VIEW') entry.viewCount += 1;
      else if (log.action === 'MEDIA_DOWNLOAD') entry.downloadCount += 1;
      else if (log.action === 'MEDIA_ZOOM') entry.zoomCount += 1;
      else if (log.action === 'MEDIA_VIDEO_PLAY') entry.videoPlayCount += 1;
      else if (log.action === 'MEDIA_FAVORITE') entry.favoriteCount += 1;
      else if (log.action === 'MEDIA_COPY_LINK' || log.action === 'MEDIA_SHARE' || log.action === 'MEDIA_OPEN_DRIVE') {
        entry.shareCount += 1;
      }
      if (isoTime > entry.lastSeenAt) entry.lastSeenAt = isoTime;
    };

    for (const log of logs) {
      const isoTime = log.occurredAt.toISOString();
      const dateStr = isoTime.slice(0, 10);
      uniqueIps.add(log.ipAddress);
      if (log.userId) uniqueAccounts.add(log.userId);
      else guestOnlyIps.add(log.ipAddress);

      actionCounts.set(log.action, (actionCounts.get(log.action) || 0) + 1);
      if (log.flushedFromGuest) flushedFromGuestCount += 1;

      if (log.deviceType === 'MOBILE') deviceCounts.MOBILE += 1;
      else if (log.deviceType === 'TABLET') deviceCounts.TABLET += 1;
      else if (log.deviceType === 'DESKTOP') deviceCounts.DESKTOP += 1;
      else deviceCounts.OTHER += 1;

      if (log.browser) {
        browserCounts.set(log.browser, (browserCounts.get(log.browser) || 0) + 1);
      }

      if (log.action === 'GALLERY_VIEW') totalGalleryViews += 1;
      else if (log.action === 'MEDIA_VIEW') totalMediaViews += 1;
      else if (log.action === 'MEDIA_DOWNLOAD' || log.action === 'MEDIA_ZIP_DOWNLOAD') totalDownloads += 1;
      else if (log.action === 'MEDIA_ZOOM') totalZooms += 1;
      else if (log.action === 'MEDIA_VIDEO_PLAY') totalVideoPlays += 1;
      else if (log.action === 'MEDIA_FAVORITE') totalFavorites += 1;
      else if (
        log.action === 'MEDIA_SHARE' ||
        log.action === 'MEDIA_COPY_LINK' ||
        log.action === 'MEDIA_OPEN_DRIVE' ||
        log.action === 'MEDIA_EMAIL_SEND'
      ) {
        totalSharesAndLinks += 1;
      } else if (log.action === 'MEDIA_INFO_OPEN') totalInfoOpens += 1;
      else if (log.action === 'FOLDER_OPEN' || log.action === 'SEARCH_QUERY' || log.action === 'FACE_SEARCH') {
        totalFolderAndSearches += 1;
      } else if (log.action === 'BOOTH_STUDIO_EDIT') {
        totalBoothStudioEdits += 1;
      } else if (log.action === 'BOOTH_CLAIM_UNLOCK') {
        totalBoothUnlocks += 1;
      }

      // Daily trend bucket
      let day = dailyMap.get(dateStr);
      if (!day) {
        day = {
          date: dateStr,
          galleryViews: 0,
          mediaViews: 0,
          downloads: 0,
          zooms: 0,
          videoPlays: 0,
          totalInteractions: 0,
          ips: new Set(),
          users: new Set(),
        };
        dailyMap.set(dateStr, day);
      }
      day.totalInteractions += 1;
      day.ips.add(log.ipAddress);
      if (log.userId) day.users.add(log.userId);
      if (log.action === 'GALLERY_VIEW') day.galleryViews += 1;
      else if (log.action === 'MEDIA_VIEW') day.mediaViews += 1;
      else if (log.action === 'MEDIA_DOWNLOAD' || log.action === 'MEDIA_ZIP_DOWNLOAD') day.downloads += 1;
      else if (log.action === 'MEDIA_ZOOM') day.zooms += 1;
      else if (log.action === 'MEDIA_VIDEO_PLAY') day.videoPlays += 1;

      const deviceSummary = [log.deviceType || 'DESKTOP', log.browser || 'Browser', log.os || 'OS'].join(' · ');

      // Per-Account or Per-Guest-IP Aggregation
      if (log.user) {
        let acc = accountMap.get(log.user.id);
        if (!acc) {
          acc = {
            userId: log.user.id,
            name: log.user.name,
            email: log.user.email,
            phoneNumber: log.user.phoneNumber,
            avatarUrl: log.user.avatarUrl,
            role: log.user.role,
            nim: log.user.powerplayParticipant?.nim || null,
            division: log.user.powerplayParticipant?.division || null,
            lanyardStatus: log.user.powerplayParticipant?.lanyardStatus || null,
            ips: new Set(),
            lastIp: log.ipAddress,
            deviceSummary,
            galleryViews: 0,
            mediaViews: 0,
            downloads: 0,
            zipDownloads: 0,
            zooms: 0,
            videoPlays: 0,
            favorites: 0,
            shares: 0,
            driveOpens: 0,
            infoOpens: 0,
            folderOpens: 0,
            searches: 0,
            studioEdits: 0,
            boothUnlocks: 0,
            totalInteractions: 0,
            flushedEventsCount: 0,
            firstSeenAt: isoTime,
            lastSeenAt: isoTime,
            mediaMap: new Map(),
          };
          accountMap.set(log.user.id, acc);
        }
        acc.ips.add(log.ipAddress);
        if (isoTime < acc.firstSeenAt) acc.firstSeenAt = isoTime;
        if (isoTime > acc.lastSeenAt) {
          acc.lastSeenAt = isoTime;
          acc.lastIp = log.ipAddress;
          acc.deviceSummary = deviceSummary;
        }
        if (log.flushedFromGuest) acc.flushedEventsCount += 1;
        applyActionToBucket(acc, log.action);
        updateViewerMediaMap(acc.mediaMap, log, isoTime);
      } else {
        let g = guestIpMap.get(log.ipAddress);
        if (!g) {
          g = {
            ipAddress: log.ipAddress,
            visitorIds: new Set(),
            deviceType: log.deviceType || 'DESKTOP',
            browser: log.browser || 'Unknown',
            os: log.os || 'Unknown',
            galleryViews: 0,
            mediaViews: 0,
            downloads: 0,
            zipDownloads: 0,
            zooms: 0,
            videoPlays: 0,
            favorites: 0,
            shares: 0,
            driveOpens: 0,
            infoOpens: 0,
            folderOpens: 0,
            searches: 0,
            studioEdits: 0,
            boothUnlocks: 0,
            totalInteractions: 0,
            firstSeenAt: isoTime,
            lastSeenAt: isoTime,
            mediaMap: new Map(),
          };
          guestIpMap.set(log.ipAddress, g);
        }
        if (log.visitorId) g.visitorIds.add(log.visitorId);
        if (isoTime < g.firstSeenAt) g.firstSeenAt = isoTime;
        if (isoTime > g.lastSeenAt) {
          g.lastSeenAt = isoTime;
          g.deviceType = log.deviceType || g.deviceType;
          g.browser = log.browser || g.browser;
          g.os = log.os || g.os;
        }
        applyActionToBucket(g, log.action);
        updateViewerMediaMap(g.mediaMap, log, isoTime);
      }

      // Per-Media Aggregation (who viewed / downloaded / zoomed this exact photo/video and how many times!)
      if (log.media) {
        let mAgg = mediaMap.get(log.media.id);
        if (!mAgg) {
          mAgg = {
            mediaId: log.media.id,
            originalName: log.media.originalName,
            type: log.media.type,
            isBoothMedia: Boolean(log.media.isBoothMedia),
            thumbnailUrl: log.media.thumbnailUrl,
            eventSlug: log.event?.slug || null,
            eventTitle: log.event?.title || null,
            views: 0,
            downloads: 0,
            zooms: 0,
            videoPlays: 0,
            favorites: 0,
            shares: 0,
            driveOpens: 0,
            infoOpens: 0,
            totalInteractions: 0,
            uniqueUsers: new Set(),
            uniqueIps: new Set(),
            viewersMap: new Map(),
          };
          mediaMap.set(log.media.id, mAgg);
        }
        mAgg.totalInteractions += 1;
        mAgg.uniqueIps.add(log.ipAddress);
        if (log.userId) mAgg.uniqueUsers.add(log.userId);
        if (log.action === 'MEDIA_VIEW') mAgg.views += 1;
        else if (log.action === 'MEDIA_DOWNLOAD') mAgg.downloads += 1;
        else if (log.action === 'MEDIA_ZOOM') mAgg.zooms += 1;
        else if (log.action === 'MEDIA_VIDEO_PLAY') mAgg.videoPlays += 1;
        else if (log.action === 'MEDIA_FAVORITE') mAgg.favorites += 1;
        else if (log.action === 'MEDIA_COPY_LINK' || log.action === 'MEDIA_SHARE') mAgg.shares += 1;
        else if (log.action === 'MEDIA_OPEN_DRIVE') mAgg.driveOpens += 1;
        else if (log.action === 'MEDIA_INFO_OPEN') mAgg.infoOpens += 1;

        const viewerKey = log.user ? `user:${log.user.id}` : `ip:${log.ipAddress}`;
        let mv = mAgg.viewersMap.get(viewerKey);
        if (!mv) {
          mv = {
            key: viewerKey,
            kind: log.user ? 'USER' : 'GUEST_IP',
            userId: log.user?.id || null,
            name: log.user?.name || `Tamu (${log.ipAddress})`,
            email: log.user?.email || null,
            nim: log.user?.powerplayParticipant?.nim || null,
            division: log.user?.powerplayParticipant?.division || null,
            avatarUrl: log.user?.avatarUrl || null,
            ipAddress: log.ipAddress,
            deviceSummary,
            viewCount: 0,
            downloadCount: 0,
            zoomCount: 0,
            videoPlayCount: 0,
            shareCount: 0,
            flushedFromGuest: log.flushedFromGuest,
            lastSeenAt: isoTime,
          };
          mAgg.viewersMap.set(viewerKey, mv);
        }
        if (log.action === 'MEDIA_VIEW') mv.viewCount += 1;
        else if (log.action === 'MEDIA_DOWNLOAD') mv.downloadCount += 1;
        else if (log.action === 'MEDIA_ZOOM') mv.zoomCount += 1;
        else if (log.action === 'MEDIA_VIDEO_PLAY') mv.videoPlayCount += 1;
        else if (log.action === 'MEDIA_COPY_LINK' || log.action === 'MEDIA_SHARE' || log.action === 'MEDIA_OPEN_DRIVE') {
          mv.shareCount += 1;
        }
        if (log.flushedFromGuest) mv.flushedFromGuest = true;
        if (isoTime > mv.lastSeenAt) {
          mv.lastSeenAt = isoTime;
          mv.ipAddress = log.ipAddress;
        }
      }

      // Per-Photobooth-Session Aggregation (Tab Photobooth Publik + QR Code Claim)
      if (isPhotoboothLog(log)) {
        const bInfo = extractBoothSessionInfo(log);
        if (bInfo) {
          let bAgg = boothSessionMap.get(bInfo.sessionKey);
          if (!bAgg) {
            bAgg = {
              sessionKey: bInfo.sessionKey,
              shortCode: bInfo.shortCode,
              style: bInfo.style,
              layout: bInfo.layout,
              eventSlug: log.event?.slug || null,
              eventTitle: log.event?.title || null,
              channels: new Set(),
              views: 0,
              qrUnlocks: 0,
              downloads: 0,
              zipDownloads: 0,
              videoPlays: 0,
              studioEdits: 0,
              sharesAndLinks: 0,
              totalInteractions: 0,
              uniqueUsers: new Set(),
              uniqueIps: new Set(),
              firstSeenAt: isoTime,
              lastSeenAt: isoTime,
              viewersMap: new Map(),
            };
            boothSessionMap.set(bInfo.sessionKey, bAgg);
          }
          if (!bAgg.layout && bInfo.layout) bAgg.layout = bInfo.layout;
          if (bAgg.style === 'signature' && bInfo.style !== 'signature') bAgg.style = bInfo.style;
          bAgg.channels.add(bInfo.channel);
          bAgg.totalInteractions += 1;
          bAgg.uniqueIps.add(log.ipAddress);
          if (log.userId) bAgg.uniqueUsers.add(log.userId);
          if (isoTime < bAgg.firstSeenAt) bAgg.firstSeenAt = isoTime;
          if (isoTime > bAgg.lastSeenAt) bAgg.lastSeenAt = isoTime;

          if (log.action === 'GALLERY_VIEW' || log.action === 'MEDIA_VIEW') bAgg.views += 1;
          else if (log.action === 'BOOTH_CLAIM_UNLOCK') bAgg.qrUnlocks += 1;
          else if (log.action === 'MEDIA_DOWNLOAD') bAgg.downloads += 1;
          else if (log.action === 'MEDIA_ZIP_DOWNLOAD') bAgg.zipDownloads += 1;
          else if (log.action === 'MEDIA_VIDEO_PLAY') bAgg.videoPlays += 1;
          else if (log.action === 'BOOTH_STUDIO_EDIT' || log.action === 'MEDIA_ZOOM') bAgg.studioEdits += 1;
          else if (log.action === 'MEDIA_SHARE' || log.action === 'MEDIA_COPY_LINK' || log.action === 'MEDIA_EMAIL_SEND') {
            bAgg.sharesAndLinks += 1;
          }

          const bViewerKey = log.user ? `user:${log.user.id}` : `ip:${log.ipAddress}`;
          let bv = bAgg.viewersMap.get(bViewerKey);
          if (!bv) {
            bv = {
              key: bViewerKey,
              kind: log.user ? 'USER' : 'GUEST_IP',
              userId: log.user?.id || null,
              name: log.user?.name || `Tamu (${log.ipAddress})`,
              email: log.user?.email || null,
              nim: log.user?.powerplayParticipant?.nim || null,
              division: log.user?.powerplayParticipant?.division || null,
              ipAddress: log.ipAddress,
              deviceSummary,
              viewCount: 0,
              unlockCount: 0,
              downloadCount: 0,
              videoPlayCount: 0,
              editCount: 0,
              shareCount: 0,
              flushedFromGuest: log.flushedFromGuest,
              lastSeenAt: isoTime,
            };
            bAgg.viewersMap.set(bViewerKey, bv);
          }
          if (log.action === 'GALLERY_VIEW' || log.action === 'MEDIA_VIEW') bv.viewCount += 1;
          else if (log.action === 'BOOTH_CLAIM_UNLOCK') bv.unlockCount += 1;
          else if (log.action === 'MEDIA_DOWNLOAD' || log.action === 'MEDIA_ZIP_DOWNLOAD') bv.downloadCount += 1;
          else if (log.action === 'MEDIA_VIDEO_PLAY') bv.videoPlayCount += 1;
          else if (log.action === 'BOOTH_STUDIO_EDIT' || log.action === 'MEDIA_ZOOM') bv.editCount += 1;
          else if (log.action === 'MEDIA_SHARE' || log.action === 'MEDIA_COPY_LINK' || log.action === 'MEDIA_EMAIL_SEND') {
            bv.shareCount += 1;
          }
          if (log.flushedFromGuest) bv.flushedFromGuest = true;
          if (isoTime > bv.lastSeenAt) {
            bv.lastSeenAt = isoTime;
            bv.ipAddress = log.ipAddress;
          }
        }
      }
    }

    const accountViewers = Array.from(accountMap.values())
      .map((a) => ({
        userId: a.userId,
        name: a.name,
        email: a.email,
        phoneNumber: a.phoneNumber,
        avatarUrl: a.avatarUrl,
        role: a.role,
        nim: a.nim,
        division: a.division,
        lanyardStatus: a.lanyardStatus,
        ipAddresses: Array.from(a.ips).slice(0, 10),
        lastIp: a.lastIp,
        deviceSummary: a.deviceSummary,
        galleryViews: a.galleryViews,
        mediaViews: a.mediaViews,
        uniqueMediaViewedCount: a.mediaMap.size,
        downloads: a.downloads,
        zipDownloads: a.zipDownloads,
        zooms: a.zooms,
        videoPlays: a.videoPlays,
        favorites: a.favorites,
        shares: a.shares,
        driveOpens: a.driveOpens,
        infoOpens: a.infoOpens,
        folderOpens: a.folderOpens,
        searches: a.searches,
        studioEdits: a.studioEdits,
        boothUnlocks: a.boothUnlocks,
        totalInteractions: a.totalInteractions,
        flushedEventsCount: a.flushedEventsCount,
        firstSeenAt: a.firstSeenAt,
        lastSeenAt: a.lastSeenAt,
        topMedia: Array.from(a.mediaMap.values())
          .sort((x, y) => y.viewCount + y.downloadCount * 2 - (x.viewCount + x.downloadCount * 2))
          .slice(0, 30),
      }))
      .sort((a, b) => b.totalInteractions - a.totalInteractions || b.lastSeenAt.localeCompare(a.lastSeenAt));

    const guestIpViewers = Array.from(guestIpMap.values())
      .map((g) => ({
        ipAddress: g.ipAddress,
        visitorIdsCount: g.visitorIds.size,
        deviceType: g.deviceType,
        browser: g.browser,
        os: g.os,
        deviceSummary: `${g.deviceType} · ${g.browser} / ${g.os}`,
        galleryViews: g.galleryViews,
        mediaViews: g.mediaViews,
        uniqueMediaViewedCount: g.mediaMap.size,
        downloads: g.downloads,
        zipDownloads: g.zipDownloads,
        zooms: g.zooms,
        videoPlays: g.videoPlays,
        favorites: g.favorites,
        shares: g.shares,
        driveOpens: g.driveOpens,
        infoOpens: g.infoOpens,
        folderOpens: g.folderOpens,
        searches: g.searches,
        studioEdits: g.studioEdits,
        boothUnlocks: g.boothUnlocks,
        totalInteractions: g.totalInteractions,
        firstSeenAt: g.firstSeenAt,
        lastSeenAt: g.lastSeenAt,
        topMedia: Array.from(g.mediaMap.values())
          .sort((x, y) => y.viewCount + y.downloadCount * 2 - (x.viewCount + x.downloadCount * 2))
          .slice(0, 30),
      }))
      .sort((a, b) => b.totalInteractions - a.totalInteractions || b.lastSeenAt.localeCompare(a.lastSeenAt))
      .slice(0, 200);

    const topMedia = Array.from(mediaMap.values())
      .map((m) => ({
        mediaId: m.mediaId,
        originalName: m.originalName,
        type: m.type,
        isBoothMedia: m.isBoothMedia,
        thumbnailUrl: m.thumbnailUrl,
        eventSlug: m.eventSlug,
        eventTitle: m.eventTitle,
        views: m.views,
        uniqueAccounts: m.uniqueUsers.size,
        uniqueIps: m.uniqueIps.size,
        downloads: m.downloads,
        zooms: m.zooms,
        videoPlays: m.videoPlays,
        favorites: m.favorites,
        shares: m.shares,
        driveOpens: m.driveOpens,
        infoOpens: m.infoOpens,
        totalInteractions: m.totalInteractions,
        viewers: Array.from(m.viewersMap.values())
          .sort((a, b) => b.viewCount + b.downloadCount - (a.viewCount + a.downloadCount))
          .slice(0, 50),
      }))
      .sort((a, b) => b.views - a.views || b.totalInteractions - a.totalInteractions)
      .slice(0, 120);

    const actionBreakdown = Array.from(actionCounts.entries())
      .map(([action, count]) => ({ action, count }))
      .sort((a, b) => b.count - a.count);

    const browserBreakdown = Array.from(browserCounts.entries())
      .map(([browser, count]) => ({ browser, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 8);

    const dailyTrends = Array.from(dailyMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .slice(-14)
      .map((d) => ({
        date: d.date,
        galleryViews: d.galleryViews,
        mediaViews: d.mediaViews,
        downloads: d.downloads,
        zooms: d.zooms,
        videoPlays: d.videoPlays,
        totalInteractions: d.totalInteractions,
        uniqueIps: d.ips.size,
        uniqueUsers: d.users.size,
      }));

    const recentLogs = logs.slice(0, 200).map((l) => ({
      id: l.id,
      occurredAt: l.occurredAt.toISOString(),
      action: l.action,
      ipAddress: l.ipAddress,
      deviceType: l.deviceType,
      browser: l.browser,
      os: l.os,
      flushedFromGuest: l.flushedFromGuest,
      metadata: l.metadata,
      user: l.user
        ? {
            id: l.user.id,
            name: l.user.name,
            email: l.user.email,
            avatarUrl: l.user.avatarUrl,
            nim: l.user.powerplayParticipant?.nim || null,
            division: l.user.powerplayParticipant?.division || null,
          }
        : null,
      media: l.media
        ? {
            id: l.media.id,
            type: l.media.type,
            isBoothMedia: Boolean(l.media.isBoothMedia),
            thumbnailUrl: l.media.thumbnailUrl,
            originalName: l.media.originalName,
          }
        : null,
      event: l.event
        ? {
            id: l.event.id,
            slug: l.event.slug,
            title: l.event.title,
          }
        : null,
    }));

    const boothSessions = Array.from(boothSessionMap.values())
      .map((b) => ({
        sessionKey: b.sessionKey,
        shortCode: b.shortCode,
        style: b.style,
        layout: b.layout,
        eventSlug: b.eventSlug,
        eventTitle: b.eventTitle,
        channels: Array.from(b.channels),
        views: b.views,
        qrUnlocks: b.qrUnlocks,
        downloads: b.downloads,
        zipDownloads: b.zipDownloads,
        videoPlays: b.videoPlays,
        studioEdits: b.studioEdits,
        sharesAndLinks: b.sharesAndLinks,
        uniqueAccounts: b.uniqueUsers.size,
        uniqueIps: b.uniqueIps.size,
        totalInteractions: b.totalInteractions,
        firstSeenAt: b.firstSeenAt,
        lastSeenAt: b.lastSeenAt,
        viewers: Array.from(b.viewersMap.values())
          .sort((x, y) => y.viewCount + y.downloadCount * 2 - (x.viewCount + x.downloadCount * 2))
          .slice(0, 60),
      }))
      .sort((a, b) => b.totalInteractions - a.totalInteractions || b.lastSeenAt.localeCompare(a.lastSeenAt))
      .slice(0, 120);

    return res.json({
      success: true,
      range: rangeParam,
      scope: scopeParam,
      eventSlug: targetEvent?.slug || null,
      summary: {
        totalEvents: logs.length,
        totalGalleryViews,
        totalMediaViews,
        totalCombinedViews: totalGalleryViews + totalMediaViews,
        uniqueAccountsCount: uniqueAccounts.size,
        uniqueIpsCount: uniqueIps.size,
        guestOnlyIpsCount: guestOnlyIps.size,
        totalDownloads,
        totalZooms,
        totalVideoPlays,
        totalFavorites,
        totalSharesAndLinks,
        totalInfoOpens,
        totalFolderAndSearches,
        totalBoothStudioEdits,
        totalBoothUnlocks,
        uniqueBoothSessionsCount: boothSessions.length,
        flushedFromGuestCount,
      },
      events: eventsRows,
      actionBreakdown,
      deviceBreakdown: deviceCounts,
      browserBreakdown,
      dailyTrends,
      accountViewers,
      guestIpViewers,
      topMedia,
      boothSessions,
      recentLogs,
    });
  } catch (err: any) {
    console.error('[Gallery Analytics] Admin report error:', err);
    return res.status(500).json({ error: err?.message || 'Gagal memuat laporan analitik galeri.' });
  }
});

export default router;
