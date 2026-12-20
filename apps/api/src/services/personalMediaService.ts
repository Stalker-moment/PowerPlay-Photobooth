import { prisma } from '../prisma.js';

export type PersonalMatchSource = 'AI_FACE' | 'MANUAL_INDEX' | 'USER_CONFIRMED';

export function computeSimilarityScore(distance: number): number {
  const d = Math.max(0, distance);
  if (d <= 0.2) {
    return Math.round(99 - (d / 0.2) * 4);
  } else if (d <= 0.35) {
    const t = (d - 0.2) / 0.15;
    return Math.round(95 - t * 7);
  } else if (d <= 0.5) {
    const t = (d - 0.35) / 0.15;
    return Math.round(88 - t * 12);
  } else if (d <= 0.65) {
    const t = (d - 0.5) / 0.15;
    return Math.round(76 - t * 16);
  } else {
    const t = Math.min(1, (d - 0.65) / 0.15);
    return Math.round(60 - t * 20);
  }
}

interface RawPersonalRow {
  id: number;
  type: string;
  thumbnailUrl: string;
  previewUrl: string | null;
  driveFileId: string | null;
  driveUrl: string | null;
  driveDownloadUrl: string | null;
  driveSyncStatus: string | null;
  originalName: string | null;
  originalSize: number | null;
  originalPrunedAt: Date | null;
  createdAt: Date;
  bestMatchDistance?: number | string | null;
  videoTimestamps?: number[] | null;
}

export interface MergedPersonalMediaResult {
  status: number;
  body: Record<string, any>;
}

const GLOBAL_VISIBILITY_SQL = `
  (
    e.id IS NULL
    OR (e.is_public = true AND (e.access_mode = 'PUBLIC' OR e.access_mode IS NULL))
    OR e.organizer_id = $1
    OR EXISTS (SELECT 1 FROM event_members em WHERE em.event_id = e.id AND em.user_id = $1)
  )
`;

export async function fetchMergedPersonalMedia(params: {
  userId: string;
  sensitivity: number;
  eventId?: string;
  strictConsent?: boolean;
  includeRoleInUser?: boolean;
}): Promise<MergedPersonalMediaResult> {
  const { userId, sensitivity, eventId, strictConsent = true, includeRoleInUser = false } = params;

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      id: true,
      name: true,
      email: true,
      role: includeRoleInUser,
      avatarUrl: true,
      hasScannedFace: true,
      phoneNumber: true,
    },
  });

  if (!user) {
    return { status: 404, body: { error: 'User not found' } };
  }

  // Linked Lanyard participants by userId or exact case-insensitive email
  const linkedParticipants = await prisma.powerplayParticipant.findMany({
    where: {
      OR: [
        { userId },
        ...(user.email ? [{ email: { equals: user.email.trim(), mode: 'insensitive' as const } }] : []),
      ],
    },
    select: { id: true },
  });
  const linkedParticipantIds = linkedParticipants.map((p) => p.id);

  // Source 1: Manual / Vision Face Indexing (assigned_user_id or assigned_participant_id)
  const manualSql = eventId
    ? `
      SELECT
        m.id,
        m.type,
        m.thumbnail_url AS "thumbnailUrl",
        m.preview_url AS "previewUrl",
        m.drive_file_id AS "driveFileId",
        m.drive_url AS "driveUrl",
        m.drive_download_url AS "driveDownloadUrl",
        m.drive_sync_status AS "driveSyncStatus",
        m.original_name AS "originalName",
        m.original_size AS "originalSize",
        m.original_pruned_at AS "originalPrunedAt",
        m.created_at AS "createdAt",
        ARRAY_AGG(DISTINCT mf.video_timestamp) FILTER (WHERE mf.video_timestamp IS NOT NULL) AS "videoTimestamps"
      FROM media_faces mf
      JOIN media m ON m.id = mf.media_id
      WHERE m.event_id = $3
        AND (mf.assigned_user_id = $1 OR mf.assigned_participant_id = ANY($2::int[]))
      GROUP BY m.id
      ORDER BY m.created_at DESC;
    `
    : `
      SELECT
        m.id,
        m.type,
        m.thumbnail_url AS "thumbnailUrl",
        m.preview_url AS "previewUrl",
        m.drive_file_id AS "driveFileId",
        m.drive_url AS "driveUrl",
        m.drive_download_url AS "driveDownloadUrl",
        m.drive_sync_status AS "driveSyncStatus",
        m.original_name AS "originalName",
        m.original_size AS "originalSize",
        m.original_pruned_at AS "originalPrunedAt",
        m.created_at AS "createdAt",
        ARRAY_AGG(DISTINCT mf.video_timestamp) FILTER (WHERE mf.video_timestamp IS NOT NULL) AS "videoTimestamps"
      FROM media_faces mf
      JOIN media m ON m.id = mf.media_id
      LEFT JOIN events e ON e.id = m.event_id
      WHERE ${GLOBAL_VISIBILITY_SQL}
        AND (mf.assigned_user_id = $1 OR mf.assigned_participant_id = ANY($2::int[]))
      GROUP BY m.id
      ORDER BY m.created_at DESC;
    `;

  // Source 2: User self-confirmations ("Ada Anda di foto ini? -> Ya")
  const confirmedSql = eventId
    ? `
      SELECT
        m.id,
        m.type,
        m.thumbnail_url AS "thumbnailUrl",
        m.preview_url AS "previewUrl",
        m.drive_file_id AS "driveFileId",
        m.drive_url AS "driveUrl",
        m.drive_download_url AS "driveDownloadUrl",
        m.drive_sync_status AS "driveSyncStatus",
        m.original_name AS "originalName",
        m.original_size AS "originalSize",
        m.original_pruned_at AS "originalPrunedAt",
        m.created_at AS "createdAt"
      FROM match_feedback fb
      JOIN media m ON m.id = fb.media_id
      WHERE fb.user_id = $1 AND fb.feedback = 'CONFIRMED' AND m.event_id = $2
      ORDER BY fb.updated_at DESC, m.created_at DESC;
    `
    : `
      SELECT
        m.id,
        m.type,
        m.thumbnail_url AS "thumbnailUrl",
        m.preview_url AS "previewUrl",
        m.drive_file_id AS "driveFileId",
        m.drive_url AS "driveUrl",
        m.drive_download_url AS "driveDownloadUrl",
        m.drive_sync_status AS "driveSyncStatus",
        m.original_name AS "originalName",
        m.original_size AS "originalSize",
        m.original_pruned_at AS "originalPrunedAt",
        m.created_at AS "createdAt"
      FROM match_feedback fb
      JOIN media m ON m.id = fb.media_id
      LEFT JOIN events e ON e.id = m.event_id
      WHERE fb.user_id = $1 AND fb.feedback = 'CONFIRMED'
        AND ${GLOBAL_VISIBILITY_SQL}
      ORDER BY fb.updated_at DESC, m.created_at DESC;
    `;

  const [manualRows, confirmedRows, consent] = await Promise.all([
    prisma.$queryRawUnsafe<RawPersonalRow[]>(
      manualSql,
      ...(eventId ? [userId, linkedParticipantIds, eventId] : [userId, linkedParticipantIds])
    ),
    prisma.$queryRawUnsafe<RawPersonalRow[]>(
      confirmedSql,
      ...(eventId ? [userId, eventId] : [userId])
    ),
    prisma.consentRecord.findFirst({
      where: { userId, purpose: 'FACE_ENROLLMENT' },
      orderBy: { grantedAt: 'desc' },
    }),
  ]);

  const profileIncomplete = !user.name?.trim() || !user.phoneNumber?.trim() || !user.email?.trim();
  const consentRejected = strictConsent
    ? !consent || !consent.granted || Boolean(consent.revokedAt)
    : Boolean(consent && (!consent.granted || consent.revokedAt));

  // Preserve original gate behavior ONLY when the user has neither manual face assignments nor self-confirmations
  if (manualRows.length === 0 && confirmedRows.length === 0) {
    if (!user.hasScannedFace) {
      return {
        status: 403,
        body: {
          locked: true,
          message: 'Face scan required to unlock personal gallery.',
        },
      };
    }
    if (profileIncomplete) {
      return {
        status: 403,
        body: {
          code: 'PROFILE_REQUIRED',
          error: 'Lengkapi data diri sebelum mencari foto.',
        },
      };
    }
    if (consentRejected) {
      return {
        status: 403,
        body: {
          locked: true,
          consentRevoked: true,
          message:
            'Face matching consent has been withdrawn. Please grant consent in Privacy Centre to search your photos.',
        },
      };
    }
  }

  // Source 3: AI vector similarity match (runs only when user has scanned face, complete profile, and active consent)
  let aiRows: RawPersonalRow[] = [];
  if (user.hasScannedFace && !profileIncomplete && !consentRejected) {
    const aiSql = eventId
      ? `
        SELECT
          m.id,
          m.type,
          m.thumbnail_url AS "thumbnailUrl",
          m.preview_url AS "previewUrl",
          m.drive_file_id AS "driveFileId",
          m.drive_url AS "driveUrl",
          m.drive_download_url AS "driveDownloadUrl",
          m.drive_sync_status AS "driveSyncStatus",
          m.original_name AS "originalName",
          m.original_size AS "originalSize",
          m.original_pruned_at AS "originalPrunedAt",
          m.created_at AS "createdAt",
          MIN(mf.embedding <=> u.face_embedding) AS "bestMatchDistance",
          ARRAY_AGG(DISTINCT mf.video_timestamp) FILTER (WHERE mf.video_timestamp IS NOT NULL) AS "videoTimestamps"
        FROM media_faces mf
        JOIN media m ON m.id = mf.media_id
        JOIN users u ON u.id = $1
        WHERE m.event_id = $3
          AND m.ai_status = 'DONE'
          AND u.face_embedding IS NOT NULL
          AND (mf.embedding <=> u.face_embedding) <= $2
        GROUP BY m.id
        ORDER BY "bestMatchDistance" ASC, m.created_at DESC;
      `
      : `
        SELECT
          m.id,
          m.type,
          m.thumbnail_url AS "thumbnailUrl",
          m.preview_url AS "previewUrl",
          m.drive_file_id AS "driveFileId",
          m.drive_url AS "driveUrl",
          m.drive_download_url AS "driveDownloadUrl",
          m.drive_sync_status AS "driveSyncStatus",
          m.original_name AS "originalName",
          m.original_size AS "originalSize",
          m.original_pruned_at AS "originalPrunedAt",
          m.created_at AS "createdAt",
          MIN(mf.embedding <=> u.face_embedding) AS "bestMatchDistance",
          ARRAY_AGG(DISTINCT mf.video_timestamp) FILTER (WHERE mf.video_timestamp IS NOT NULL) AS "videoTimestamps"
        FROM media_faces mf
        JOIN media m ON m.id = mf.media_id
        LEFT JOIN events e ON e.id = m.event_id
        JOIN users u ON u.id = $1
        WHERE m.ai_status = 'DONE'
          AND u.face_embedding IS NOT NULL
          AND ${GLOBAL_VISIBILITY_SQL}
          AND (mf.embedding <=> u.face_embedding) <= $2
        GROUP BY m.id
        ORDER BY "bestMatchDistance" ASC, m.created_at DESC;
      `;

    aiRows = await prisma.$queryRawUnsafe<RawPersonalRow[]>(
      aiSql,
      ...(eventId ? [userId, sensitivity, eventId] : [userId, sensitivity])
    );
  }

  // Merge all 3 sources keyed by media.id
  type MergedEntry = {
    row: RawPersonalRow;
    bestMatchDistance: number | null;
    similarityScore: number | null;
    matchSource: PersonalMatchSource;
    videoTimestamps: number[] | null;
  };
  const merged = new Map<number, MergedEntry>();

  const unionTimestamps = (a?: number[] | null, b?: number[] | null): number[] | null => {
    const set = new Set<number>([...(a || []), ...(b || [])]);
    return set.size > 0 ? Array.from(set).sort((x, y) => x - y) : null;
  };

  for (const r of aiRows) {
    const dist =
      r.bestMatchDistance !== null && r.bestMatchDistance !== undefined ? Number(r.bestMatchDistance) : null;
    const score = dist !== null ? computeSimilarityScore(dist) : null;
    merged.set(r.id, {
      row: r,
      bestMatchDistance: dist,
      similarityScore: score,
      matchSource: 'AI_FACE',
      videoTimestamps: r.videoTimestamps || null,
    });
  }

  for (const r of manualRows) {
    const existing = merged.get(r.id);
    if (existing) {
      existing.matchSource = 'MANUAL_INDEX';
      existing.similarityScore = 100;
      existing.videoTimestamps = unionTimestamps(existing.videoTimestamps, r.videoTimestamps);
    } else {
      merged.set(r.id, {
        row: r,
        bestMatchDistance: 0,
        similarityScore: 100,
        matchSource: 'MANUAL_INDEX',
        videoTimestamps: r.videoTimestamps || null,
      });
    }
  }

  for (const r of confirmedRows) {
    const existing = merged.get(r.id);
    if (existing) {
      existing.matchSource = 'USER_CONFIRMED';
      if (existing.similarityScore === null) {
        existing.similarityScore = 100;
      }
    } else {
      merged.set(r.id, {
        row: r,
        bestMatchDistance: null,
        similarityScore: 100,
        matchSource: 'USER_CONFIRMED',
        videoTimestamps: null,
      });
    }
  }

  const allMediaIds = Array.from(merged.keys());
  const [feedbacks, favorites] =
    allMediaIds.length > 0
      ? await Promise.all([
          prisma.matchFeedback.findMany({
            where: { userId, mediaId: { in: allMediaIds } },
            select: { mediaId: true, feedback: true },
          }),
          prisma.userFavorite.findMany({
            where: { userId, mediaId: { in: allMediaIds } },
            select: { mediaId: true },
          }),
        ])
      : [[], []];

  const feedbackMap = new Map<number, string>(feedbacks.map((f) => [f.mediaId, f.feedback]));
  const favSet = new Set<number>(favorites.map((f) => f.mediaId));

  const sourcePriority: Record<PersonalMatchSource, number> = {
    USER_CONFIRMED: 0,
    MANUAL_INDEX: 1,
    AI_FACE: 2,
  };

  const items = Array.from(merged.values())
    .map((entry) => {
      const r = entry.row;
      const userFeedback = feedbackMap.get(r.id) || (entry.matchSource === 'USER_CONFIRMED' ? 'CONFIRMED' : null);
      return {
        id: r.id,
        type: r.type,
        thumbnailUrl: r.thumbnailUrl,
        previewUrl: r.previewUrl,
        driveFileId: r.driveFileId,
        driveUrl: r.driveUrl,
        driveDownloadUrl: r.driveDownloadUrl,
        driveSyncStatus: r.driveSyncStatus,
        originalName: r.originalName,
        originalSize: r.originalSize,
        originalPrunedAt: r.originalPrunedAt,
        createdAt: r.createdAt,
        bestMatchDistance: entry.bestMatchDistance,
        similarityScore: entry.similarityScore,
        confidenceScore: entry.similarityScore,
        videoTimestamps: entry.videoTimestamps,
        userFeedback,
        isFavorited: favSet.has(r.id),
        matchSource: entry.matchSource,
      };
    })
    .sort((a, b) => {
      const aRej = a.userFeedback === 'REJECTED' ? 1 : 0;
      const bRej = b.userFeedback === 'REJECTED' ? 1 : 0;
      if (aRej !== bRej) return aRej - bRej;

      const simDiff = (b.similarityScore ?? 0) - (a.similarityScore ?? 0);
      if (simDiff !== 0) return simDiff;

      const srcDiff = sourcePriority[a.matchSource] - sourcePriority[b.matchSource];
      if (srcDiff !== 0) return srcDiff;

      return new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime();
    });

  return {
    status: 200,
    body: {
      success: true,
      sensitivity,
      count: items.length,
      needsFaceScan: !user.hasScannedFace,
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
        manualCount: items.filter((i) => i.matchSource === 'MANUAL_INDEX').length,
        topConfidence: items.length > 0 ? items[0].similarityScore : 0,
        avgConfidence:
          items.length > 0
            ? Math.round(items.reduce((acc, i) => acc + (i.similarityScore || 0), 0) / items.length)
            : 0,
      },
      items,
    },
  };
}
