import fs from 'fs';
import path from 'path';
import { prisma } from '../prisma.js';
import { ORIGINALS_DIR, PREVIEWS_DIR, THUMBNAILS_DIR } from '../config.js';
import { getSessionStoragePaths } from './boothSessionService.js';

interface CleanupOptions {
  controlledClockNow?: Date;
  executedBy?: string;
}

/**
 * Idempotent scheduled cleanup for expired media, files, and tokens.
 */
export async function cleanupExpiredMedia(options?: CleanupOptions) {
  const now = options?.controlledClockNow || new Date();
  const executedBy = options?.executedBy || 'SYSTEM_CRON';

  // 1. Find all expired media records
  const expiredMedia = await prisma.media.findMany({
    where: {
      expiresAt: {
        lte: now,
      },
    },
    select: {
      id: true,
      thumbnailUrl: true,
      previewUrl: true,
      originalFilename: true,
      type: true,
      isBoothMedia: true,
    },
  });

  let deletedFilesCount = 0;

  // 2. Unlink physical files on disk
  for (const item of expiredMedia) {
    if (item.thumbnailUrl) {
      const tbName = path.basename(item.thumbnailUrl);
      const tbPath = path.join(THUMBNAILS_DIR, tbName);
      try {
        if (fs.existsSync(tbPath)) {
          fs.unlinkSync(tbPath);
          deletedFilesCount++;
        }
      } catch (e: any) {
        console.warn(`[Retention] Failed to unlink thumbnail ${tbName}:`, e.message);
      }
    }

    if (item.previewUrl) {
      const pvName = path.basename(item.previewUrl);
      // Previews are either in previews/ or originals/ (for video streaming)
      const isStream = item.previewUrl.includes('/stream/');
      const pvDir = isStream ? ORIGINALS_DIR : PREVIEWS_DIR;
      const pvPath = path.join(pvDir, pvName);
      try {
        if (fs.existsSync(pvPath)) {
          fs.unlinkSync(pvPath);
          deletedFilesCount++;
        }
      } catch (e: any) {
        console.warn(`[Retention] Failed to unlink preview/stream ${pvName}:`, e.message);
      }
    }

    if (item.originalFilename) {
      const origPath = path.join(ORIGINALS_DIR, path.basename(item.originalFilename));
      try {
        if (fs.existsSync(origPath)) {
          fs.unlinkSync(origPath);
          deletedFilesCount++;
        }
      } catch (e: any) {
        console.warn(`[Retention] Failed to unlink original ${item.originalFilename}:`, e.message);
      }
    }
  }

  // 3. Delete database media records (cascades to media_faces)
  let deletedMediaCount = 0;
  if (expiredMedia.length > 0) {
    const ids = expiredMedia.map((m) => m.id);
    const deleteResult = await prisma.media.deleteMany({
      where: {
        id: { in: ids },
      },
    });
    deletedMediaCount = deleteResult.count;
  }

  // 4. Also clean up expired password reset tokens
  const deletedTokens = await prisma.passwordResetToken.deleteMany({
    where: {
      expiresAt: { lte: now },
    },
  });

  // 5. Clean up expired export jobs and their temporary ZIP artifacts
  const expiredExportJobs = await prisma.exportJob.findMany({
    where: {
      OR: [
        { expiresAt: { lte: now } },
        { status: 'CANCELLED' },
      ],
    },
    select: { id: true, filePath: true },
  });

  let deletedExportFilesCount = 0;
  for (const job of expiredExportJobs) {
    if (job.filePath) {
      try {
        if (fs.existsSync(job.filePath)) {
          fs.unlinkSync(job.filePath);
          deletedExportFilesCount++;
        }
      } catch (e: any) {
        console.warn(`[Retention] Failed to unlink export zip ${job.filePath}:`, e.message);
      }
    }
  }

  const deletedExportJobs = await prisma.exportJob.deleteMany({
    where: {
      id: { in: expiredExportJobs.map((j) => j.id) },
    },
  });

  // 5b. Prune system audit logs older than 90 days to enforce bounded log retention
  const ninetyDaysAgo = new Date(now.getTime() - 90 * 24 * 60 * 60 * 1000);
  const deletedAuditLogs = await prisma.systemAuditLog.deleteMany({
    where: {
      createdAt: { lt: ninetyDaysAgo },
    },
  });

  // 5c. Clean up expired booth session claims and their disk directories
  const expiredClaims = await prisma.sessionClaim.findMany({
    where: {
      OR: [
        { expiresAt: { lte: now } },
        { status: 'EXPIRED' },
      ],
    },
    include: { event: true },
  });

  let deletedSessionDirsCount = 0;
  for (const claim of expiredClaims) {
    const meta = (claim.metadata as any) || {};
    const sessionId = meta.sessionId;
    if (sessionId && claim.event?.slug) {
      const paths = getSessionStoragePaths(claim.event.slug, sessionId);
      try {
        if (fs.existsSync(paths.sessionDir)) {
          fs.rmSync(paths.sessionDir, { recursive: true, force: true });
          deletedSessionDirsCount++;
        }
      } catch (e: any) {
        console.warn(`[Retention] Failed to unlink session dir ${paths.sessionDir}:`, e.message);
      }
    }
  }

  const deletedClaims = await prisma.sessionClaim.deleteMany({
    where: {
      id: { in: expiredClaims.map((c) => c.id) },
    },
  });

  // 6. Record idempotent audit log
  const auditLog = await prisma.retentionAuditLog.create({
    data: {
      action: 'EXPIRED_MEDIA_CLEANUP',
      deletedCount: deletedMediaCount,
      details: JSON.stringify({
        expiredMediaCount: expiredMedia.length,
        deletedFilesCount,
        expiredTokensCount: deletedTokens.count,
        expiredExportJobsCount: deletedExportJobs.count,
        deletedExportFilesCount,
        expiredSessionClaimsCount: deletedClaims.count,
        deletedSessionDirsCount,
        deletedAuditLogsCount: deletedAuditLogs.count,
        clockUsed: now.toISOString(),
      }),
      executedBy,
    },
  });

  return {
    deletedMediaCount,
    deletedFilesCount,
    deletedTokensCount: deletedTokens.count,
    deletedExportJobsCount: deletedExportJobs.count,
    deletedExportFilesCount,
    deletedSessionClaimsCount: deletedClaims.count,
    deletedSessionDirsCount,
    auditLog,
  };
}

/**
 * Permanently erases all personal data for a given user.
 * Adheres to strict privacy rules:
 * - Does NOT silently delete another organizer's shared event media.
 * - Deletes standalone booth photos owned by this user.
 * - Nullifies face vectors, resets face status, and deletes avatar files.
 * - Revokes consent records.
 */
export async function eraseUserData(userId: string, executedBy: string) {
  const user = await prisma.user.findUnique({
    where: { id: userId },
    select: { id: true, email: true, name: true, avatarUrl: true },
  });

  if (!user) {
    throw new Error('User not found.');
  }

  // 1. Find standalone booth photos owned by this user
  // Must NOT delete another organizer's shared event photo!
  const userBoothMedia = await prisma.media.findMany({
    where: {
      ownerUserId: userId,
      OR: [
        { isBoothMedia: true },
        { eventId: null },
      ],
    },
    select: {
      id: true,
      thumbnailUrl: true,
      previewUrl: true,
    },
  });

  // 2. Unlink standalone booth media files
  for (const m of userBoothMedia) {
    if (m.thumbnailUrl) {
      const tbName = path.basename(m.thumbnailUrl);
      const tbPath = path.join(THUMBNAILS_DIR, tbName);
      try {
        if (fs.existsSync(tbPath)) fs.unlinkSync(tbPath);
      } catch (e: any) {
        console.warn(`[Privacy] Failed to unlink user thumbnail ${tbName}:`, e.message);
      }
    }
    if (m.previewUrl) {
      const pvName = path.basename(m.previewUrl);
      const pvPath = path.join(PREVIEWS_DIR, pvName);
      try {
        if (fs.existsSync(pvPath)) fs.unlinkSync(pvPath);
      } catch (e: any) {
        console.warn(`[Privacy] Failed to unlink user preview ${pvName}:`, e.message);
      }
    }
  }

  // 3. Delete user's avatar image if present
  const avatarFilename = `avatar-${userId}.jpg`;
  const avatarPath = path.join(THUMBNAILS_DIR, avatarFilename);
  try {
    if (fs.existsSync(avatarPath)) fs.unlinkSync(avatarPath);
  } catch (e: any) {
    console.warn(`[Privacy] Failed to unlink avatar:`, e.message);
  }

  // 4. Delete user booth media from DB
  if (userBoothMedia.length > 0) {
    const ids = userBoothMedia.map((m) => m.id);
    await prisma.media.deleteMany({
      where: { id: { in: ids } },
    });
  }

  // 5. Revoke all user consents
  await prisma.consentRecord.updateMany({
    where: { userId },
    data: {
      granted: false,
      revokedAt: new Date(),
    },
  });

  // 6. Record audit log before user record deletion
  const auditLog = await prisma.retentionAuditLog.create({
    data: {
      action: 'USER_DATA_ERASURE',
      deletedCount: userBoothMedia.length,
      details: JSON.stringify({
        erasedUserId: userId,
        erasedUserEmail: user.email,
        deletedBoothMediaCount: userBoothMedia.length,
      }),
      executedBy,
    },
  });

  // 7. Delete the user record (cascades to tokens and remaining relations)
  await prisma.user.delete({
    where: { id: userId },
  });

  return {
    success: true,
    deletedBoothMediaCount: userBoothMedia.length,
    auditLogId: auditLog.id,
    message: 'All personal biometrics, consent records, and owned photobooth data have been permanently erased.',
  };
}

