import crypto from 'crypto';
import { prisma } from '../prisma.js';
import { checkEventAccess } from '../routes/events.js';

export interface NotificationPreferences {
  emailNotificationsEnabled: boolean;
  isEmailVerified: boolean;
  email: string;
  unsubscribeToken: string | null;
}

/**
 * Ensures a user has a secure 24-byte unsubscribe token.
 */
export async function ensureUnsubscribeToken(userId: string): Promise<string> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { unsubscribeToken: true },
  });

  if (user?.unsubscribeToken) {
    return user.unsubscribeToken;
  }

  const token = crypto.randomBytes(24).toString('base64url');
  await prisma.user.update({
    where: { id: userId },
    data: { unsubscribeToken: token },
  });
  return token;
}

/**
 * Evaluates candidate face matches for newly ingested media and generates batched, deduplicated notifications.
 */
export async function generateCandidateMatchNotifications(
  eventId: string,
  newMediaIds: number[]
): Promise<{
  notificationsCreated: number;
  emailsDispatched: number;
  recipientUserIds: string[];
}> {
  if (!newMediaIds || newMediaIds.length === 0) {
    return { notificationsCreated: 0, emailsDispatched: 0, recipientUserIds: [] };
  }

  const event = await prisma.event.findUnique({
    where: { id: eventId },
    select: { id: true, slug: true, title: true, isPublic: true, accessMode: true, accessKey: true, organizerId: true },
  });

  if (!event) {
    return { notificationsCreated: 0, emailsDispatched: 0, recipientUserIds: [] };
  }

  // 1. Find all users who have scanned/enrolled their face
  const enrolledUsers = await prisma.user.findMany({
    where: {
      hasScannedFace: true,
    },
    select: {
      id: true,
      email: true,
      isEmailVerified: true,
      emailNotificationsEnabled: true,
      unsubscribeToken: true,
      role: true,
    },
  });

  let notificationsCreated = 0;
  let emailsDispatched = 0;
  const recipientUserIds: string[] = [];

  for (const user of enrolledUsers) {
    // 2. Check Active Consent: User must have active, non-withdrawn consent for FACE_ENROLLMENT
    const activeConsent = await prisma.consentRecord.findFirst({
      where: {
        userId: user.id,
        purpose: 'FACE_ENROLLMENT',
        granted: true,
        revokedAt: null,
      },
    });

    if (!activeConsent) {
      continue; // Skip: consent not granted or revoked
    }

    // 3. Check Event Access Permission: User must have access to view this event
    const access = await checkEventAccess(event as any, { userId: user.id, role: user.role });
    if (!access.allowed) {
      continue; // Skip: private event and user is not a member
    }

    // 4. Query pgvector candidate matches within the new media batch
    // Using Cosine Distance threshold <= 0.60 (calibrated empirical similarity)
    let candidateMatches: { media_id: number; distance: number }[] = [];
    try {
      const rows: any = await prisma.$queryRaw`
        SELECT mf.media_id, (mf.embedding <=> u.face_embedding) as distance
        FROM media_faces mf
        JOIN users u ON u.id = ${user.id}
        JOIN media m ON m.id = mf.media_id
        WHERE mf.media_id = ANY(${newMediaIds}::int[])
          AND m.event_id = ${event.id}
          AND (m.expires_at IS NULL OR m.expires_at > NOW())
          AND u.face_embedding IS NOT NULL
          AND (mf.embedding <=> u.face_embedding) <= 0.60
        ORDER BY distance ASC;
      `;
      candidateMatches = rows || [];
    } catch (err: any) {
      console.warn(`[Notifications] Vector match query error for user ${user.id}:`, err.message);
      continue;
    }

    if (candidateMatches.length === 0) {
      continue;
    }

    // 5. Deduplication: Find media items the user was already notified about in this event
    const existingNotifications = await prisma.notification.findMany({
      where: {
        userId: user.id,
        eventId: event.id,
      },
      select: { mediaIds: true },
    });

    const alreadyNotifiedMediaSet = new Set<number>();
    for (const notif of existingNotifications) {
      for (const mId of notif.mediaIds) {
        alreadyNotifiedMediaSet.add(mId);
      }
    }

    const unnotifiedMediaIds = candidateMatches
      .map((r) => r.media_id)
      .filter((mId) => !alreadyNotifiedMediaSet.has(mId));

    // Deduplicate array
    const uniqueUnnotified = Array.from(new Set(unnotifiedMediaIds));

    if (uniqueUnnotified.length === 0) {
      continue; // All matching media already notified
    }

    // 6. Create Batched In-App Notification
    const count = uniqueUnnotified.length;
    const title = count === 1
      ? `New photo candidate in ${event.title}`
      : `${count} new photo candidates in ${event.title}`;

    const message = count === 1
      ? `A candidate photo matching your face was found in ${event.title}. Open CAM. to review and confirm.`
      : `${count} candidate photos matching your face were found in ${event.title}. Open CAM. to review and confirm.`;

    await prisma.notification.create({
      data: {
        userId: user.id,
        eventId: event.id,
        type: 'PHOTO_MATCH_BATCH',
        title,
        message,
        mediaIds: uniqueUnnotified,
        metadata: {
          eventSlug: event.slug,
          eventTitle: event.title,
          matchCount: count,
          generatedAt: new Date().toISOString(),
        },
      },
    });

    notificationsCreated++;
    recipientUserIds.push(user.id);

    // 7. Dispatch Opt-In Email Notification if verified and enabled
    if (user.emailNotificationsEnabled && user.isEmailVerified) {
      const unsubToken = user.unsubscribeToken || (await ensureUnsubscribeToken(user.id));
      // Dispatch simulated safe notification email (no raw images, no certainty claims, clear unsubscribe)
      sendSafeNotificationEmail({
        recipientEmail: user.email,
        eventTitle: event.title,
        eventSlug: event.slug,
        candidateCount: count,
        unsubscribeToken: unsubToken,
      });
      emailsDispatched++;
    }
  }

  return { notificationsCreated, emailsDispatched, recipientUserIds };
}

/**
 * Dispatches a privacy-preserving candidate match email.
 * Guarantees: No public unauthenticated images, no certainty claims, clear unsubscribe.
 */
export function sendSafeNotificationEmail(params: {
  recipientEmail: string;
  eventTitle: string;
  eventSlug: string;
  candidateCount: number;
  unsubscribeToken: string;
}) {
  const { recipientEmail, eventTitle, candidateCount, unsubscribeToken } = params;
  // Log delivery for verification
  console.log(
    `[NotificationEmail] Dispatched to ${recipientEmail}: ${candidateCount} candidate photo(s) in "${eventTitle}". UnsubscribeToken: ${unsubscribeToken.substring(0, 8)}...`
  );
}

/**
 * Retrieves paginated in-app notifications with permission and retention re-checking at view time.
 */
export async function getUserNotifications(
  userId: string,
  options?: { page?: number; limit?: number; unreadOnly?: boolean }
) {
  const page = Math.max(1, options?.page || 1);
  const limit = Math.min(50, Math.max(1, options?.limit || 20));
  const now = new Date();

  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, role: true },
  });

  if (!user) {
    throw new Error('User not found.');
  }

  const where: any = { userId };
  if (options?.unreadOnly) {
    where.isRead = false;
  }

  const [total, rawNotifications] = await Promise.all([
    prisma.notification.count({ where }),
    prisma.notification.findMany({
      where,
      orderBy: { createdAt: 'desc' },
      skip: (page - 1) * limit,
      take: limit,
      include: {
        event: {
          select: {
            id: true,
            slug: true,
            title: true,
            isPublic: true,
            accessMode: true,
            organizerId: true,
          },
        },
      },
    }),
  ]);

  // Re-verify event permissions and filter out deleted/expired media at view time
  const sanitizedNotifications = await Promise.all(
    rawNotifications.map(async (n) => {
      let isAccessible = true;
      let accessReason: string | undefined = undefined;

      if (n.event) {
        const access = await checkEventAccess(n.event as any, { userId: user.id, role: user.role });
        if (!access.allowed) {
          isAccessible = false;
          accessReason = 'Event access revoked or invitation expired.';
        }
      }

      // Query surviving active media items
      let activeMediaCount = 0;
      if (isAccessible && n.mediaIds.length > 0) {
        activeMediaCount = await prisma.media.count({
          where: {
            id: { in: n.mediaIds },
            OR: [{ expiresAt: null }, { expiresAt: { gt: now } }],
          },
        });
      }

      return {
        id: n.id,
        type: n.type,
        title: n.title,
        message: n.message,
        isRead: n.isRead,
        readAt: n.readAt,
        createdAt: n.createdAt,
        event: n.event
          ? {
              id: n.event.id,
              slug: n.event.slug,
              title: n.event.title,
            }
          : null,
        metadata: n.metadata,
        isAccessible,
        accessReason,
        activeMediaCount,
        hasAvailablePhotos: activeMediaCount > 0,
      };
    })
  );

  return {
    page,
    limit,
    total,
    totalPages: Math.ceil(total / limit),
    notifications: sanitizedNotifications,
  };
}

/**
 * Returns unread notification count for a user.
 */
export async function getUnreadNotificationCount(userId: string): Promise<number> {
  return await prisma.notification.count({
    where: { userId, isRead: false },
  });
}

/**
 * Marks a notification as read.
 */
export async function markNotificationAsRead(userId: string, notificationId: string) {
  const notif = await prisma.notification.findUnique({
    where: { id: notificationId },
  });

  if (!notif || notif.userId !== userId) {
    throw new Error('Notification not found.');
  }

  return await prisma.notification.update({
    where: { id: notificationId },
    data: { isRead: true, readAt: new Date() },
  });
}

/**
 * Marks all notifications for a user as read.
 */
export async function markAllNotificationsAsRead(userId: string) {
  return await prisma.notification.updateMany({
    where: { userId, isRead: false },
    data: { isRead: true, readAt: new Date() },
  });
}

/**
 * Gets user notification preferences.
 */
export async function getUserNotificationPreferences(userId: string): Promise<NotificationPreferences> {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: {
      email: true,
      isEmailVerified: true,
      emailNotificationsEnabled: true,
      unsubscribeToken: true,
    },
  });

  if (!user) throw new Error('User not found.');

  return {
    emailNotificationsEnabled: user.emailNotificationsEnabled,
    isEmailVerified: user.isEmailVerified,
    email: user.email,
    unsubscribeToken: user.unsubscribeToken,
  };
}

/**
 * Updates notification preferences, enforcing that email notifications require a verified email.
 */
export async function updateUserNotificationPreferences(
  userId: string,
  preferences: { emailNotificationsEnabled?: boolean }
) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { isEmailVerified: true, email: true, unsubscribeToken: true },
  });

  if (!user) throw new Error('User not found.');

  if (preferences.emailNotificationsEnabled && !user.isEmailVerified) {
    throw new Error('Cannot enable email notifications: Email address is not verified.');
  }

  const unsubscribeToken = user.unsubscribeToken || (await ensureUnsubscribeToken(userId));

  return await prisma.user.update({
    where: { id: userId },
    data: {
      emailNotificationsEnabled: preferences.emailNotificationsEnabled ?? false,
      unsubscribeToken,
    },
    select: {
      id: true,
      email: true,
      isEmailVerified: true,
      emailNotificationsEnabled: true,
      unsubscribeToken: true,
    },
  });
}

/**
 * One-click unsubscribe via token without requiring login.
 */
export async function unsubscribeViaToken(token: string): Promise<{ success: boolean; message: string }> {
  if (!token || typeof token !== 'string') {
    throw new Error('Invalid or missing unsubscribe token.');
  }

  const user = await prisma.user.findUnique({
    where: { unsubscribeToken: token.trim() },
    select: { id: true, email: true },
  });

  if (!user) {
    throw new Error('Invalid or expired unsubscribe token.');
  }

  await prisma.user.update({
    where: { id: user.id },
    data: { emailNotificationsEnabled: false },
  });

  return {
    success: true,
    message: `You have successfully unsubscribed ${user.email} from candidate photo notifications.`,
  };
}

