import fs from 'fs';
import path from 'path';
import crypto from 'crypto';
import { prisma } from '../prisma.js';
import { BACKUPS_DIR } from '../config.js';
import { recordAuditLog } from './systemService.js';
import { cleanupExpiredMedia } from './retention.js';

export interface BackupMetadata {
  version: string;
  createdAt: string;
  checksum: string;
  recordCounts: Record<string, number>;
  sourceEnvironment: string;
}

export interface BackupBundle {
  metadata: BackupMetadata;
  data: {
    users: any[];
    events: any[];
    media: any[];
    collections: any[];
    kiosks: any[];
    boothTemplates: any[];
    sessionClaims: any[];
    eventAnalytics: any[];
    matchFeedback: any[];
    consentRecords: any[];
    notifications: any[];
    powerplayParticipants?: any[];
    powerplayProfileLinks?: any[];
  };
}

/**
 * Creates a system backup bundle of all core tables with SHA-256 checksum integrity.
 */
export async function createSystemBackup(options?: {
  destinationPath?: string;
  executedBy?: { userId?: string; email?: string; ipAddress?: string };
}) {
  const [
    users,
    events,
    media,
    collections,
    kiosks,
    boothTemplates,
    sessionClaims,
    eventAnalytics,
    matchFeedback,
    consentRecords,
    notifications,
    powerplayParticipants,
    powerplayProfileLinks,
  ] = await Promise.all([
    prisma.user.findMany(),
    prisma.event.findMany(),
    prisma.media.findMany(),
    prisma.collection.findMany(),
    prisma.offlineKiosk.findMany(),
    prisma.boothTemplate.findMany(),
    prisma.sessionClaim.findMany(),
    prisma.eventAnalytics.findMany(),
    prisma.matchFeedback.findMany(),
    prisma.consentRecord.findMany(),
    prisma.notification.findMany(),
    prisma.powerplayParticipant.findMany(),
    prisma.powerplayProfileLink.findMany(),
  ]);

  const recordCounts = {
    users: users.length,
    events: events.length,
    media: media.length,
    collections: collections.length,
    kiosks: kiosks.length,
    boothTemplates: boothTemplates.length,
    sessionClaims: sessionClaims.length,
    eventAnalytics: eventAnalytics.length,
    matchFeedback: matchFeedback.length,
    consentRecords: consentRecords.length,
    notifications: notifications.length,
    powerplayParticipants: powerplayParticipants.length,
    powerplayProfileLinks: powerplayProfileLinks.length,
  };

  const dataPayload = {
    users,
    events,
    media,
    collections,
    kiosks,
    boothTemplates,
    sessionClaims,
    eventAnalytics,
    matchFeedback,
    consentRecords,
    notifications,
    powerplayParticipants,
    powerplayProfileLinks,
  };

  const serializedData = JSON.stringify(dataPayload);
  const checksum = crypto.createHash('sha256').update(serializedData).digest('hex');

  const bundle: BackupBundle = {
    metadata: {
      version: '1.0',
      createdAt: new Date().toISOString(),
      checksum,
      recordCounts,
      sourceEnvironment: process.env.NODE_ENV || 'production',
    },
    data: dataPayload,
  };

  const filename = `cam-backup-${Date.now()}-${checksum.substring(0, 8)}.json`;
  const filePath = options?.destinationPath || path.join(BACKUPS_DIR, filename);

  const parentDir = path.dirname(filePath);
  if (!fs.existsSync(parentDir)) {
    fs.mkdirSync(parentDir, { recursive: true });
  }

  fs.writeFileSync(filePath, JSON.stringify(bundle, null, 2), 'utf-8');
  const fileSize = fs.statSync(filePath).size;

  await recordAuditLog('TRIGGER_BACKUP', {
    userId: options?.executedBy?.userId,
    userEmail: options?.executedBy?.email,
    ipAddress: options?.executedBy?.ipAddress,
    details: { filename, filePath, fileSize, recordCounts, checksum },
    status: 'SUCCESS',
  });

  return {
    success: true,
    filename,
    filePath,
    fileSize,
    checksum,
    recordCounts,
    createdAt: bundle.metadata.createdAt,
  };
}

/**
 * Restores a system backup bundle, verifying SHA-256 checksum and enforcing post-restore retention compliance.
 */
export async function restoreSystemBackup(
  backupFilePath: string,
  options?: {
    executedBy?: { userId?: string; email?: string; ipAddress?: string };
    skipRetentionPrune?: boolean;
  }
) {
  if (!fs.existsSync(backupFilePath)) {
    throw new Error(`Backup file not found at: ${backupFilePath}`);
  }

  const fileContent = fs.readFileSync(backupFilePath, 'utf-8');
  let bundle: BackupBundle;
  try {
    bundle = JSON.parse(fileContent);
  } catch (err: any) {
    throw new Error(`Invalid JSON format in backup bundle: ${err.message}`);
  }

  if (!bundle.metadata || !bundle.data) {
    throw new Error('Malformed backup bundle: missing metadata or data section');
  }

  // 1. Verify SHA-256 Checksum
  const computedChecksum = crypto
    .createHash('sha256')
    .update(JSON.stringify(bundle.data))
    .digest('hex');

  if (computedChecksum !== bundle.metadata.checksum) {
    throw new Error(
      `Backup integrity check failed: computed checksum ${computedChecksum} does not match header ${bundle.metadata.checksum}`
    );
  }

  const now = new Date();
  const restoredCounts: Record<string, number> = {};

  // 2. Safely restore core records using upserts / idempotent transactions
  await prisma.$transaction(async (tx) => {
    // Users
    for (const u of bundle.data.users || []) {
      const { faceEmbedding, ...userData } = u;
      await tx.user.upsert({
        where: { id: u.id },
        create: {
          ...userData,
          createdAt: new Date(u.createdAt),
          updatedAt: new Date(u.updatedAt || u.createdAt),
        },
        update: {
          name: u.name,
          role: u.role,
          avatarUrl: u.avatarUrl,
          hasScannedFace: u.hasScannedFace,
          updatedAt: new Date(),
        },
      });
    }
    restoredCounts.users = (bundle.data.users || []).length;

    // Events
    for (const ev of bundle.data.events || []) {
      await tx.event.upsert({
        where: { id: ev.id },
        create: {
          ...ev,
          date: ev.date ? new Date(ev.date) : null,
          createdAt: new Date(ev.createdAt),
          updatedAt: new Date(ev.updatedAt || ev.createdAt),
        },
        update: {
          title: ev.title,
          description: ev.description,
          coverUrl: ev.coverUrl,
          location: ev.location,
          isPublic: ev.isPublic,
          accessMode: ev.accessMode,
          accessKey: ev.accessKey,
          retentionDays: ev.retentionDays,
          updatedAt: new Date(),
        },
      });
    }
    restoredCounts.events = (bundle.data.events || []).length;

    // Media
    for (const m of bundle.data.media || []) {
      const { updatedAt, ...mediaData } = m;
      await tx.media.upsert({
        where: { id: m.id },
        create: {
          ...mediaData,
          createdAt: new Date(m.createdAt),
          expiresAt: m.expiresAt ? new Date(m.expiresAt) : null,
          processedAt: m.processedAt ? new Date(m.processedAt) : null,
          leaseExpiresAt: m.leaseExpiresAt ? new Date(m.leaseExpiresAt) : null,
        },
        update: {
          aiStatus: m.aiStatus,
          expiresAt: m.expiresAt ? new Date(m.expiresAt) : null,
        },
      });
    }
    restoredCounts.media = (bundle.data.media || []).length;

    // Booth Templates
    for (const bt of bundle.data.boothTemplates || []) {
      await tx.boothTemplate.upsert({
        where: { id: bt.id },
        create: {
          ...bt,
          createdAt: new Date(bt.createdAt),
          updatedAt: new Date(bt.updatedAt || bt.createdAt),
        },
        update: {
          name: bt.name,
          layout: bt.layout,
          style: bt.style,
          primaryColor: bt.primaryColor,
          backgroundColor: bt.backgroundColor,
          textColor: bt.textColor,
          borderColor: bt.borderColor,
          overlayUrl: bt.overlayUrl,
          logoUrl: bt.logoUrl,
          customTitle: bt.customTitle,
          customSubtitle: bt.customSubtitle,
          poseGuidance: bt.poseGuidance,
          updatedAt: new Date(),
        },
      });
    }
    restoredCounts.boothTemplates = (bundle.data.boothTemplates || []).length;

    // Session Claims
    for (const sc of bundle.data.sessionClaims || []) {
      await tx.sessionClaim.upsert({
        where: { id: sc.id },
        create: {
          ...sc,
          claimedAt: sc.claimedAt ? new Date(sc.claimedAt) : null,
          expiresAt: new Date(sc.expiresAt),
          createdAt: new Date(sc.createdAt),
          updatedAt: new Date(sc.updatedAt || sc.createdAt),
        },
        update: {
          status: sc.status,
          claimedByUserId: sc.claimedByUserId,
          claimedAt: sc.claimedAt ? new Date(sc.claimedAt) : null,
          updatedAt: new Date(),
        },
      });
    }
    restoredCounts.sessionClaims = (bundle.data.sessionClaims || []).length;

    // Event Analytics
    for (const ea of bundle.data.eventAnalytics || []) {
      await tx.eventAnalytics.upsert({
        where: { id: ea.id },
        create: {
          ...ea,
          metricDate: new Date(ea.metricDate),
          createdAt: new Date(ea.createdAt),
          updatedAt: new Date(ea.updatedAt || ea.createdAt),
        },
        update: {
          count: ea.count,
          updatedAt: new Date(),
        },
      });
    }
    restoredCounts.eventAnalytics = (bundle.data.eventAnalytics || []).length;

    // Consent Records
    for (const cr of bundle.data.consentRecords || []) {
      await tx.consentRecord.upsert({
        where: { id: cr.id },
        create: {
          id: cr.id,
          userId: cr.userId,
          purpose: cr.purpose,
          version: cr.version || '2026.1',
          granted: cr.granted,
          ipAddress: cr.ipAddress || null,
          userAgent: cr.userAgent || null,
          grantedAt: cr.grantedAt ? new Date(cr.grantedAt) : new Date(),
          revokedAt: cr.revokedAt ? new Date(cr.revokedAt) : null,
        },
        update: {
          granted: cr.granted,
          revokedAt: cr.revokedAt ? new Date(cr.revokedAt) : null,
        },
      });
    }
    // Notifications
    for (const n of bundle.data.notifications || []) {
      await tx.notification.upsert({
        where: { id: n.id },
        create: {
          id: n.id,
          userId: n.userId,
          eventId: n.eventId,
          type: n.type,
          title: n.title,
          message: n.message,
          mediaIds: n.mediaIds || [],
          metadata: n.metadata,
          isRead: n.isRead,
          readAt: n.readAt ? new Date(n.readAt) : null,
          createdAt: new Date(n.createdAt),
          updatedAt: new Date(n.updatedAt || n.createdAt),
        },
        update: {
          title: n.title,
          message: n.message,
          mediaIds: n.mediaIds || [],
          isRead: n.isRead,
          readAt: n.readAt ? new Date(n.readAt) : null,
        },
      });
    }
    restoredCounts.notifications = (bundle.data.notifications || []).length;
    restoredCounts.consentRecords = (bundle.data.consentRecords || []).length;

    // PowerPlay Web Participants (Unified Backend)
    for (const pp of bundle.data.powerplayParticipants || []) {
      await tx.powerplayParticipant.upsert({
        where: { id: pp.id },
        create: {
          id: pp.id,
          nim: pp.nim,
          alias: pp.alias ?? null,
          name: pp.name,
          division: pp.division,
          role: pp.role ?? '',
          bio: pp.bio ?? '',
          createdAt: pp.createdAt ? new Date(pp.createdAt) : new Date(),
          updatedAt: pp.updatedAt ? new Date(pp.updatedAt) : new Date(),
        },
        update: {
          nim: pp.nim,
          alias: pp.alias ?? null,
          name: pp.name,
          division: pp.division,
          role: pp.role ?? '',
          bio: pp.bio ?? '',
          updatedAt: new Date(),
        },
      });
    }
    for (const pl of bundle.data.powerplayProfileLinks || []) {
      await tx.powerplayProfileLink.upsert({
        where: { slug: pl.slug },
        create: { slug: pl.slug, participantId: pl.participantId },
        update: { participantId: pl.participantId },
      });
    }
    restoredCounts.powerplayParticipants = (bundle.data.powerplayParticipants || []).length;
    restoredCounts.powerplayProfileLinks = (bundle.data.powerplayProfileLinks || []).length;
  });

  // 3. Post-Restore Retention Compliance Check:
  // Restoring an old backup must NOT resurrect expired items!
  let retentionCleanupResult = null;
  if (!options?.skipRetentionPrune) {
    retentionCleanupResult = await cleanupExpiredMedia({
      controlledClockNow: now,
      executedBy: 'POST_RESTORE_RETENTION_CHECK',
    });
  }

  await recordAuditLog('RESTORE_BACKUP', {
    userId: options?.executedBy?.userId,
    userEmail: options?.executedBy?.email,
    ipAddress: options?.executedBy?.ipAddress,
    details: {
      backupFile: path.basename(backupFilePath),
      restoredCounts,
      checksum: bundle.metadata.checksum,
      postRestoreCleanup: retentionCleanupResult,
    },
    status: 'SUCCESS',
  });

  return {
    success: true,
    restoredAt: now.toISOString(),
    backupMetadata: bundle.metadata,
    restoredCounts,
    postRestoreRetentionCleanup: retentionCleanupResult,
  };
}
